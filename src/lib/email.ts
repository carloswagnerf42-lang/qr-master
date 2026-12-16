/**
 * Serviço de e-mail seguro para QR MASTER.
 * Utiliza a API do Resend quando RESEND_API_KEY estiver configurada.
 * Caso contrário, opera em modo seguro com log controlado para desenvolvimento/testes,
 * sem disparar erros 500 não tratados na aplicação.
 */

interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
}

export async function sendEmail({ to, subject, html }: SendEmailParams): Promise<{ success: boolean; error?: string; mode: "resend" | "fallback" }> {
  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.EMAIL_FROM || "QR MASTER <suporte@qrmasterdigital.com>";

  if (!apiKey) {
    // Modo seguro/fallback quando chave não estiver configurada no ambiente
    if (process.env.NODE_ENV !== "production") {
      console.log(`[EMAIL FALLBACK] Para: ${to} | Assunto: ${subject}`);
    }
    return {
      success: true,
      mode: "fallback",
    };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject,
        html,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error("[EMAIL ERROR] Falha ao enviar via Resend:", errorData);
      return {
        success: false,
        error: errorData.message || "Falha ao enviar e-mail pelo provedor.",
        mode: "resend",
      };
    }

    return {
      success: true,
      mode: "resend",
    };
  } catch (error) {
    console.error("[EMAIL EXCEPTION] Erro de conexão com Resend:", error);
    return {
      success: false,
      error: "Falha de conexão com o serviço de envio de e-mails.",
      mode: "resend",
    };
  }
}

function escapeHtml(str: string): string {
  if (!str || typeof str !== "string") return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}


/**
 * Envia o e-mail oficial com o link de recuperação de senha.
 */
export async function sendPasswordResetEmail(to: string, resetUrl: string, userName?: string): Promise<{ success: boolean; error?: string; mode: "resend" | "fallback" }> {
  const safeName = userName ? escapeHtml(userName.trim()) : "";
  const greeting = safeName ? `Olá, ${safeName}!` : "Olá!";
  const safeResetUrl = escapeHtml(resetUrl.trim());
  const subject = "Recuperação de Senha — QR MASTER";

  const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Recuperação de Senha — QR MASTER</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #050A16; color: #F1F5F9; margin: 0; padding: 40px 20px; }
    .container { max-width: 560px; margin: 0 auto; background-color: #0A1F44; border: 1px solid rgba(0, 224, 255, 0.2); border-radius: 16px; padding: 36px; box-shadow: 0 20px 40px rgba(0,0,0,0.5); }
    .brand { text-align: center; margin-bottom: 28px; }
    .brand h1 { color: #00E0FF; font-size: 26px; margin: 0; font-weight: 800; letter-spacing: -0.5px; }
    .brand span { color: #94A3B8; font-size: 11px; text-transform: uppercase; letter-spacing: 2px; }
    h2 { font-size: 20px; color: #FFFFFF; margin-top: 0; margin-bottom: 16px; }
    p { color: #CBD5E1; font-size: 15px; line-height: 1.6; margin: 0 0 20px; }
    .btn-container { text-align: center; margin: 32px 0; }
    .btn { display: inline-block; background: linear-gradient(135deg, #006CFF 0%, #0084FF 100%); color: #FFFFFF !important; text-decoration: none; padding: 14px 28px; border-radius: 12px; font-weight: 700; font-size: 15px; box-shadow: 0 4px 14px rgba(0, 108, 255, 0.4); }
    .alert { background-color: rgba(245, 158, 11, 0.1); border-left: 4px solid #F59E0B; padding: 14px; border-radius: 8px; margin: 24px 0; font-size: 13px; color: #FCD34D; }
    .footer { text-align: center; margin-top: 36px; padding-top: 20px; border-top: 1px solid rgba(255,255,255,0.1); font-size: 12px; color: #64748B; }
    .link-alt { word-break: break-all; color: #38BDF8; font-size: 12px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="brand">
      <h1>QR MASTER</h1>
      <span>Conecta o seu mundo</span>
    </div>

    <h2>${greeting}</h2>
    <p>Recebemos uma solicitação para redefinir a senha da sua conta no QR MASTER.</p>
    <p>Para criar uma nova senha com segurança, clique no botão abaixo:</p>

    <div class="btn-container">
      <a href="${safeResetUrl}" class="btn" target="_blank" rel="noopener noreferrer">Redefinir Minha Senha</a>
    </div>

    <div class="alert">
      <strong>Atenção:</strong> Este link é seguro, de uso único e expira em <strong>1 hora</strong>. Se você não solicitou a redefinição de senha, nenhuma ação é necessária e sua conta permanece totalmente protegida.
    </div>

    <p style="font-size: 13px; color: #94A3B8;">Se o botão não funcionar, copie e cole o endereço abaixo no seu navegador:</p>
    <p class="link-alt">${safeResetUrl}</p>

    <div class="footer">
      © 2026 QR MASTER. Plataforma profissional de gestão de QR Codes.<br>
      Este é um e-mail transacional automático. Por favor, não responda diretamente a esta mensagem.
    </div>
  </div>
</body>
</html>
`;

  return sendEmail({
    to,
    subject,
    html,
  });
}

function renderBrandEmailShell(title: string, bodyHtml: string): string {
  return `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #050A16; color: #F1F5F9; margin: 0; padding: 40px 20px; }
    .container { max-width: 580px; margin: 0 auto; background-color: #0A1F44; border: 1px solid rgba(0, 224, 255, 0.2); border-radius: 16px; padding: 36px; box-shadow: 0 20px 40px rgba(0,0,0,0.5); }
    .brand { text-align: center; margin-bottom: 24px; }
    .brand h1 { color: #00E0FF; font-size: 24px; margin: 0; font-weight: 800; letter-spacing: -0.5px; }
    .brand span { color: #94A3B8; font-size: 11px; text-transform: uppercase; letter-spacing: 2px; }
    h2 { font-size: 19px; color: #FFFFFF; margin-top: 0; margin-bottom: 14px; }
    p { color: #CBD5E1; font-size: 14px; line-height: 1.6; margin: 0 0 16px; }
    .box { background-color: rgba(15, 23, 42, 0.7); border: 1px solid rgba(148, 163, 184, 0.2); border-radius: 10px; padding: 14px 16px; margin: 18px 0; font-size: 13px; color: #E2E8F0; }
    .btn-container { text-align: center; margin: 26px 0; }
    .btn { display: inline-block; background: linear-gradient(135deg, #006CFF 0%, #0084FF 100%); color: #FFFFFF !important; text-decoration: none; padding: 13px 26px; border-radius: 12px; font-weight: 700; font-size: 14px; }
    .footer { text-align: center; margin-top: 30px; padding-top: 18px; border-top: 1px solid rgba(255,255,255,0.1); font-size: 11px; color: #94A3B8; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="container">
    <div class="brand">
      <h1>QR MASTER</h1>
      <span>qrmasterdigital.com</span>
    </div>
    ${bodyHtml}
    <div class="footer">
      © 2026 QR MASTER • Carlos Wagner Ferreira (CNPJ 51.876.968/0001-17)<br>
      Suporte: qrmasterdigital@gmail.com • WhatsApp: +55 31 98502-9353 • Instagram @qrmasterdigital
    </div>
  </div>
</body>
</html>`;
}

/**
 * Confirma ao cliente o recebimento do pedido de reembolso (Garantia de 7 dias).
 */
export async function sendRefundRequestConfirmationEmail(params: {
  to: string;
  userName?: string;
  paymentId: string;
  planName: string;
  requestedAt: Date;
}) {
  const safeName = params.userName ? escapeHtml(params.userName.trim()) : "";
  const greeting = safeName ? `Olá, ${safeName}!` : "Olá!";
  const formattedDate = params.requestedAt.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const subject = "Recebemos sua solicitação de reembolso — QR MASTER";

  const body = `
    <h2>${greeting}</h2>
    <p>Confirmamos o recebimento da sua solicitação de reembolso dentro da garantia de 7 dias do <strong>QR MASTER</strong>.</p>
    <div class="box">
      <strong>Plano:</strong> ${escapeHtml(params.planName)}<br>
      <strong>ID do pagamento:</strong> ${escapeHtml(params.paymentId)}<br>
      <strong>Data/hora do pedido:</strong> ${escapeHtml(formattedDate)}<br>
      <strong>Status:</strong> Em análise e execução manual
    </div>
    <p>Nossa equipe conferirá o pedido e efetuará o reembolso manualmente no Mercado Pago em até <strong>2 dias úteis</strong>. Após a devolução no gateway, o prazo de crédito segue o meio utilizado (Pix ou cartão de crédito, conforme regras do Mercado Pago e do banco emissor).</p>
    <p>Seu plano pago permanece ativo até a confirmação do reembolso. Após concluído, sua conta retornará ao plano FREE (com direito a manter 1 QR dinâmico ativo escolhido por você e seus QR Codes estáticos).</p>
    <p>Qualquer dúvida, responda ou fale com nosso suporte em <strong>qrmasterdigital@gmail.com</strong> ou pelo WhatsApp <strong>+55 31 98502-9353</strong>.</p>
  `;

  return sendEmail({
    to: params.to,
    subject,
    html: renderBrandEmailShell(subject, body),
  });
}

/**
 * Alerta o responsável comercial sobre um novo pedido de reembolso (Garantia de 7 dias).
 */
export async function sendRefundRequestAdminAlertEmail(params: {
  userId: string;
  userName: string;
  userEmail: string;
  paymentId: string;
  planName: string;
  amountPaid?: number | null;
  paidAt: Date;
  requestedAt: Date;
  reason?: string | null;
}) {
  const supportEmail = process.env.SUPPORT_EMAIL || "qrmasterdigital@gmail.com";
  const subject = `[Reembolso 7 dias] Solicitação pendente — Pagamento #${params.paymentId}`;
  const paidStr = params.paidAt.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const reqStr = params.requestedAt.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const amountStr =
    typeof params.amountPaid === "number"
      ? `R$ ${params.amountPaid.toFixed(2).replace(".", ",")}`
      : "Não informado";

  const body = `
    <h2>Nova solicitação de reembolso (Garantia de 7 dias)</h2>
    <p>Um cliente registrou pedido de reembolso pelo painel. Conferir e processar manualmente no painel do Mercado Pago em até 2 dias úteis.</p>
    <div class="box">
      <strong>Cliente:</strong> ${escapeHtml(params.userName)} (${escapeHtml(params.userEmail)})<br>
      <strong>User ID:</strong> ${escapeHtml(params.userId)}<br>
      <strong>Plano:</strong> ${escapeHtml(params.planName)}<br>
      <strong>Valor pago:</strong> ${escapeHtml(amountStr)}<br>
      <strong>Payment ID (Mercado Pago):</strong> ${escapeHtml(params.paymentId)}<br>
      <strong>Pago em:</strong> ${escapeHtml(paidStr)}<br>
      <strong>Solicitado em:</strong> ${escapeHtml(reqStr)}<br>
      <strong>Motivo informado:</strong> ${escapeHtml(params.reason || "Não informado")}
    </div>
    <p>Importante: não há devolução automática pela API. Após estornar no Mercado Pago, o webhook atualizará a assinatura para REFUNDED e aplicará a regra de downgrade para FREE automaticamente.</p>
  `;

  return sendEmail({
    to: supportEmail,
    subject,
    html: renderBrandEmailShell(subject, body),
  });
}

/**
 * Envia aviso de vencimento do plano pago (7, 3, 1 dia antes ou no dia do vencimento).
 * Reforça que não há renovação automática.
 */
export async function sendSubscriptionExpirationReminderEmail(params: {
  to: string;
  userName?: string;
  planName: string;
  daysRemaining: number;
  expiresAt: Date;
  renewUrl: string;
}) {
  const safeName = params.userName ? escapeHtml(params.userName.trim()) : "";
  const greeting = safeName ? `Olá, ${safeName}!` : "Olá!";
  const expiresStr = params.expiresAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

  const timingLabel =
    params.daysRemaining <= 0
      ? "vence hoje"
      : params.daysRemaining === 1
      ? "vence amanhã (em 1 dia)"
      : `vence em ${params.daysRemaining} dias`;

  const subject = `Seu plano ${params.planName} no QR MASTER ${timingLabel}`;

  const body = `
    <h2>${greeting}</h2>
    <p>Passando para avisar que o seu plano <strong>${escapeHtml(params.planName)}</strong> no QR MASTER <strong>${escapeHtml(timingLabel)}</strong> (data de término: <strong>${escapeHtml(expiresStr)}</strong>).</p>
    <p>No QR MASTER <strong>não há renovação automática</strong> nem cobranças surpresa: você decide quando quer renovar.</p>
    <div class="box">
      <strong>O que acontece se você não renovar agora?</strong><br>
      • Seus QR Codes estáticos continuam funcionando normalmente.<br>
      • Seus QR Codes dinâmicos pausam o redirecionamento após o vencimento (exceto 1 QR dinâmico escolhido por você no plano FREE).<br>
      • Ao renovar, todos os mesmos códigos dinâmicos e destinos voltam a funcionar imediatamente — sem precisar reimprimir nada.
    </div>
    <div class="btn-container">
      <a href="${escapeHtml(params.renewUrl)}" class="btn" target="_blank" rel="noopener noreferrer">Renovar plano agora</a>
    </div>
  `;

  return sendEmail({
    to: params.to,
    subject,
    html: renderBrandEmailShell(subject, body),
  });
}
