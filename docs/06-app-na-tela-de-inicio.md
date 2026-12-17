# 06 — App na tela de início do celular (viabilidade)

**Conclusão: é viável e já está implementado.** O No Centavo é um PWA: no iPhone e no Android ele pode ser adicionado
à tela de início, abre em tela cheia com o ícone da Mira, sem barra do navegador, como um aplicativo. Não precisa de
App Store nem Google Play.

## O que falta para usar de verdade

1. **Publicar num endereço com HTTPS** (Vercel, plano grátis serve para começar). Sem endereço público não há o que
   instalar. Depende de o Thierry criar as contas Vercel e Supabase (passo a passo em `05-supabase-setup.md`).
2. **Ligar o modo nuvem (Supabase).** É o que garante que as informações do usuário ficam salvas: login lembrado,
   dados guardados no servidor, iguais no celular e no computador, e nada se perde se o celular for trocado ou o
   navegador for limpo.

## Como cada limitação foi tratada

| Limitação | Tratamento |
|---|---|
| iPhone não tem botão "Instalar" | Faixa no app explica o caminho: Compartilhar → Adicionar à Tela de Início. |
| Link aberto dentro do Instagram ou WhatsApp não instala | A faixa detecta o navegador embutido e pede para abrir no Safari. Importante para o tráfego do Instagram. |
| Android/Chrome | Botão "Instalar" nativo na faixa. |
| Safari apaga dados de sites sem uso por 7 dias | App instalado na tela de início tem armazenamento próprio e fica fora dessa regra; o app também pede armazenamento persistente. No modo nuvem os dados ficam no servidor de qualquer forma. |
| Abrir sem internet | Service worker guarda as telas; os dados da nuvem voltam quando a conexão volta. |
| Faixa insistente | "Agora não" esconde por 14 dias; já instalado, nunca aparece. |

## Limites que continuam

- Não aparece na App Store/Google Play (busca na loja). Divulgação é pelo link.
- Notificações push no iPhone só com iOS 16.4+ e app instalado (ainda não implementadas).
- Se um dia quiser estar nas lojas: empacotar com Capacitor (Apple Developer US$ 99/ano, Google Play US$ 25 uma vez).
  A Apple costuma recusar apps que são só um site embrulhado e cobra 15% a 30% de assinaturas vendidas dentro do app,
  por isso a recomendação é seguir como PWA até ter tração.

## Como testar depois de publicado

- iPhone: abrir o endereço no Safari → Compartilhar → Adicionar à Tela de Início → abrir pelo ícone.
- Android: abrir no Chrome → Instalar (faixa ou menu ⋮ → Instalar app).
