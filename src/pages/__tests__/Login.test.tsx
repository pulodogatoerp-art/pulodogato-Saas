import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Login from '../Login';

describe('Login', () => {
  it('exibe login interno sem opção de auto-cadastro público', () => {
    render(<Login />);

    expect(screen.getByText('Entrar na plataforma')).toBeInTheDocument();
    expect(screen.getByText(/Acesso comercial interno/i)).toBeInTheDocument();
    expect(screen.queryByText(/Cadastre-se/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Criar nova conta/i)).not.toBeInTheDocument();
  });

  it('permite alternar para recuperação de senha e voltar ao login', () => {
    render(<Login />);

    fireEvent.click(screen.getByRole('button', { name: /Esqueci minha senha/i }));
    expect(screen.getByText('Recuperar senha')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Entrar/i }));
    expect(screen.getByText('Entrar na plataforma')).toBeInTheDocument();
  });
});
