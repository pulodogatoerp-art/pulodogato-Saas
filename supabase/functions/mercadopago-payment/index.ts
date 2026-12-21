import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";

const ALLOWED_ROLES = ['admin', 'caixa', 'vendedor'];
const MAX_AMOUNT = 1_000_000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function jsonError(message: string, status: number, corsHeaders: Record<string, string>) {
  return new Response(JSON.stringify({ success: false, error: message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(
    req,
    'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
  );
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // --- Authentication ---
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonError('Unauthorized', 401, corsHeaders);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await callerClient.auth.getUser();
    if (!user) return jsonError('Unauthorized', 401, corsHeaders);

    // Role check
    const adminClient = createClient(supabaseUrl, serviceKey);
    const { data: roleRows, error: roleErr } = await adminClient
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id);
    if (roleErr || !(roleRows ?? []).some((r: { role: string }) => ALLOWED_ROLES.includes(r.role))) {
      return jsonError('Forbidden', 403, corsHeaders);
    }

    const ACCESS_TOKEN = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN');
    if (!ACCESS_TOKEN) {
      throw new Error('MERCADOPAGO_ACCESS_TOKEN not configured');
    }

    const body = await req.json();
    const { action, amount, description, installments, payer_email } = body;

    // --- Input validation ---
    if (!['pix', 'installments', 'card_payment'].includes(action)) {
      return jsonError('Invalid action. Use: pix, installments, or card_payment', 400, corsHeaders);
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0 || amt > MAX_AMOUNT) {
      return jsonError('Invalid amount', 400, corsHeaders);
    }
    if (payer_email && !EMAIL_RE.test(String(payer_email))) {
      return jsonError('Invalid payer_email', 400, corsHeaders);
    }
    const inst = installments == null ? 1 : Number(installments);
    if (!Number.isInteger(inst) || inst < 1 || inst > 12) {
      return jsonError('Invalid installments', 400, corsHeaders);
    }
    const desc = typeof description === 'string' ? description.slice(0, 200) : '';

    if (action === 'pix') {
      // Create Pix payment with QR code
      const payment = await fetch('https://api.mercadopago.com/v1/payments', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${ACCESS_TOKEN}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          transaction_amount: amt,
          description: desc || 'Pagamento via Pix',
          payment_method_id: 'pix',
          payer: {
            email: payer_email || 'cliente@email.com',
          },
        }),
      });

      const paymentData = await payment.json();
      if (!payment.ok) {
        console.error(JSON.stringify({ event: 'mercadopago_pix_error', status: payment.status, code: paymentData?.error ?? null }));
        throw new Error('GATEWAY_ERROR');
      }

      const qrCode = paymentData.point_of_interaction?.transaction_data?.qr_code;
      const qrCodeBase64 = paymentData.point_of_interaction?.transaction_data?.qr_code_base64;
      const ticketUrl = paymentData.point_of_interaction?.transaction_data?.ticket_url;

      return new Response(JSON.stringify({
        success: true,
        payment_id: paymentData.id,
        status: paymentData.status,
        qr_code: qrCode,
        qr_code_base64: qrCodeBase64,
        ticket_url: ticketUrl,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    } else if (action === 'installments') {
      // Calculate installments for credit card
      const installmentsList = [];
      for (let i = 1; i <= 10; i++) {
        // Simple calculation: no interest up to 3x, interest after
        let totalAmount = amt;
        let rate = 0;
        if (i > 3) {
          rate = 0.0199 * i; // ~1.99% per installment after 3x
          totalAmount = amt * (1 + rate);
        }
        const installmentAmount = totalAmount / i;
        installmentsList.push({
          installments: i,
          installment_amount: Math.round(installmentAmount * 100) / 100,
          total_amount: Math.round(totalAmount * 100) / 100,
          has_interest: i > 3,
        });
      }

      return new Response(JSON.stringify({
        success: true,
        installments: installmentsList,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    } else if (action === 'card_payment') {
      // Create a preference for card payment with installments
      const appUrl = (Deno.env.get('APP_URL') || 'https://pulodogato-erp.g-autopecaseacessorios.workers.dev').replace(/\/+$/, '');
      const preference = await fetch('https://api.mercadopago.com/checkout/preferences', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${ACCESS_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          items: [{
            title: desc || 'Pagamento',
            quantity: 1,
            unit_price: amt,
          }],
          payment_methods: {
            installments: inst || 10,
            default_installments: inst || 1,
          },
          back_urls: {
            success: appUrl,
            failure: appUrl,
          },
          auto_return: 'approved',
        }),
      });

      const prefData = await preference.json();
      if (!preference.ok) {
        console.error(JSON.stringify({ event: 'mercadopago_preference_error', status: preference.status, code: prefData?.error ?? null }));
        throw new Error('GATEWAY_ERROR');
      }

      return new Response(JSON.stringify({
        success: true,
        preference_id: prefData.id,
        init_point: prefData.init_point,
        sandbox_init_point: prefData.sandbox_init_point,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    throw new Error('Invalid action. Use: pix, installments, or card_payment');

  } catch (error: unknown) {
    console.error(JSON.stringify({ event: 'mercadopago_handler_error', type: error instanceof Error ? error.name : 'unknown' }));
    return new Response(JSON.stringify({ success: false, error: 'Erro ao processar pagamento no gateway.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
