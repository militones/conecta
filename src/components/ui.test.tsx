import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Aviso, CampoSenha } from './ui'

describe('CampoSenha', () => {
  it('começa oculta e o botão de olho alterna a visibilidade', async () => {
    render(<CampoSenha rotulo="Senha" defaultValue="segredo1" />)
    const campo = screen.getByLabelText('Senha')
    expect(campo).toHaveAttribute('type', 'password')
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }))
    expect(campo).toHaveAttribute('type', 'text')
    await userEvent.click(screen.getByRole('button', { name: 'Ocultar senha' }))
    expect(campo).toHaveAttribute('type', 'password')
  })
  it('liga a mensagem de erro ao campo para leitores de tela', () => {
    render(<CampoSenha rotulo="Senha" erro="Senha fraca" />)
    const campo = screen.getByLabelText('Senha')
    expect(campo).toHaveAttribute('aria-invalid', 'true')
    expect(campo).toHaveAccessibleDescription('Senha fraca')
  })
})

describe('Aviso', () => {
  it('erro é anunciado como alerta, com texto (não só cor)', () => {
    render(<Aviso tipo="erro">Falhou</Aviso>)
    expect(screen.getByRole('alert')).toHaveTextContent('Falhou')
  })
})
