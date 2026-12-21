# Backup Diário Criptografado do Postgres (Supabase → VM Oracle)

O repositório no GitHub é público, por isso os backups rodam de forma **100% privada na VM Oracle (`pulodogato-sefaz`)**, usando `postgres:17-alpine` + compressão `gzip -9` + criptografia **AES-256-CBC (PBKDF2, 200.000 iterações)**.

- **Agendamento:** todo dia às `06:00 UTC` (`02:00` Campo Grande / `03:00` Brasília)
- **Diretório protegido:** `/var/backups/pulodogato` (`chmod 700 root:root`)
- **Retenção padrão:** `14` dias (apaga antigos somente após novo backup válido + checksum `.sha256`)
- **Configuração privada:** `/etc/pulodogato-backup.env` (`chmod 600 root:root`)
- **Log estruturado:** `/var/log/pulodogato-backup.log` (nunca grava senha ou chave)

## 1. Ativar o primeiro backup (1 minuto)
1. No painel do Supabase (`pulodogato-Saas`), clique em **Connect** → aba **Session pooler** *(porta `5432`, compatível com IPv4 — não use "Direct connection", pois a VM Oracle é IPv4)*.
2. Copie a URI `postgresql://postgres.kxloxvlguxvvqckiahur:[SUA-SENHA]@...supabase.com:5432/postgres` (substituindo `[SUA-SENHA]` pela senha do banco).
3. Conecte na VM via SSH e edite `/etc/pulodogato-backup.env`:
   ```bash
   sudo nano /etc/pulodogato-backup.env
   ```
   Cole a URI dentro de `SUPABASE_DB_URL="..."` e salve (`Ctrl + O`, `Enter`, `Ctrl + X`).
4. Rode o teste manual:
   ```bash
   sudo bash ~/pulodogato-Saas/scripts/backup-supabase.sh
   sudo ls -lh /var/backups/pulodogato
   ```

## 2. Guardar a chave de criptografia offline (importante!)
Sem `BACKUP_ENCRYPTION_KEY`, nenhum backup `.sql.gz.enc` pode ser aberto. Exiba uma vez na sua tela privada e salve no seu gerenciador de senhas:
```bash
sudo grep '^BACKUP_ENCRYPTION_KEY=' /etc/pulodogato-backup.env
```

## 3. Copiar backups para o seu Windows (opcional, cópia externa)
```powershell
scp -i "$env:USERPROFILE\.ssh\pulodogato-oracle.key" ubuntu@129.159.53.238:/var/backups/pulodogato/pulodogato-*.enc .
```
*(Antes, se precisar baixar como `ubuntu`, copie ou leia via `sudo`.)*

## 4. Restaurar ou inspecionar um backup
- **Apenas descriptografar para leitura/conferência (seguro):**
  ```bash
  sudo bash ~/pulodogato-Saas/scripts/restore-supabase.sh /var/backups/pulodogato/ARQUIVO.sql.gz.enc --decrypt-only /tmp/inspecao.sql
  ```
- **Restaurar em um banco Postgres destino:**
  ```bash
  sudo TARGET_DB_URL="postgresql://..." bash ~/pulodogato-Saas/scripts/restore-supabase.sh /var/backups/pulodogato/ARQUIVO.sql.gz.enc
  ```
