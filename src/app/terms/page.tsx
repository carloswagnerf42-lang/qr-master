import React from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { CookiePreferencesButton } from "@/components/privacy/CookieConsent";

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Termos de Uso",
  description: "Termos e condições de uso da plataforma SaaS QR MASTER (Master Digital).",
  alternates: {
    canonical: "/terms",
  },
};

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#050A16] text-slate-100 flex flex-col justify-between selection:bg-[#0084FF] selection:text-white">
      {/* Header */}
      <header className="border-b border-slate-800/80 backdrop-blur-md sticky top-0 z-50 bg-[#050A16]/80">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" aria-label="QR MASTER — Início">
            <BrandLogo variant="horizontal" theme="dark" size="md" />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar ao início</span>
          </Link>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-4xl mx-auto px-6 py-16 space-y-10 flex-1">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/20 text-cyan-300 text-[11px] font-bold tracking-wider uppercase">
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
            <span>Documento Legal Oficial</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white font-brand">
            Termos de Uso do Serviço
          </h1>
          <p className="text-xs text-slate-400">
            Última atualização: Setembro de 2026 • QR MASTER é uma marca de Carlos Wagner Ferreira (CNPJ 51.876.968/0001-17)
          </p>
        </div>

        <div className="space-y-8 text-sm text-slate-300 leading-relaxed border-t border-slate-800 pt-8">
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">1. Objeto e Aceitação</h2>
            <p>
              Estes Termos de Uso regulam a utilização da plataforma online <strong>QR MASTER</strong> (<a href="https://qrmasterdigital.com" className="text-blue-400 hover:underline">qrmasterdigital.com</a>), uma marca de <strong>Carlos Wagner Ferreira</strong>, inscrito no <strong>CNPJ 51.876.968/0001-17</strong>. Ao criar uma conta ou utilizar quaisquer serviços de geração, personalização, redirecionamento dinâmico ou análise de QR Codes, o usuário concorda expressamente com as disposições aqui previstas.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">2. Descrição dos Planos, Cotas e Uso Justo</h2>
            <p>
              O QR MASTER oferece acesso gratuito e assinaturas pré-pagas por períodos determinados, sem renovação automática oculta:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-400">
              <li><strong>Plano FREE (R$ 0):</strong> Permite manter <strong>1 QR Code dinâmico ativo</strong> (com link editável a qualquer momento) e até <strong>5 QR Codes estáticos ativos</strong>, com scans ilimitados, download em PNG de alta resolução e Analytics básico (total de scans e distribuição por horário). A exclusão de um QR estático libera vaga para outro estático; a exclusão do dinâmico gratuito libera a vaga do dinâmico. Não inclui Campainha Inteligente, módulo de Campanhas, logotipo central ou exportação SVG/PDF. É vedada a criação múltipla ou automatizada de contas para burlar os limites gratuitos, podendo resultar em suspensão preventiva.</li>
              <li><strong>Plano PRO (R$ 19,90/mês ou R$ 99/ano):</strong> Disponibiliza cota de até <strong>15 novos QR Codes por janela mensal de 30 dias</strong> (inclusive no plano anual). A cota mensal não é cumulativa entre meses e, como proteção antiabuso, a exclusão de um QR Code dentro do mesmo mês não devolve saldo ao limite de criações daquele ciclo. Inclui QR Codes dinâmicos com link editável, Scans ilimitados, módulo de Campanhas, <strong>Campainha Inteligente com vídeo e notificações Push</strong>, Analytics completo, exportação em PNG, SVG e PDF e logotipo central personalizado.</li>
              <li><strong>Plano BUSINESS (R$ 29,90/mês ou R$ 199/ano):</strong> Concede criação ilimitada de QR Codes, scans ilimitados, exportação em lote, suporte prioritário e todos os recursos do plano PRO (incluindo Campainha Inteligente).</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">3. QR Codes Dinâmicos, Vigência e Downgrade</h2>
            <p>
              As assinaturas pagas (PRO ou BUSINESS) operam em regime pré-pago por 30 dias (mensal) ou 365 dias (anual), <strong>sem renovação automática</strong>. Enviamos avisos de vencimento por e-mail (e por WhatsApp somente quando autorizado pelo usuário) em 7, 3, 1 e 0 dias antes do término, cabendo ao usuário optar pela renovação no painel.
            </p>
            <p>
              Caso o período pago expire sem renovação, a conta retorna automaticamente ao plano FREE:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-400">
              <li>O usuário mantém <strong>1 QR Code dinâmico ativo</strong> no plano FREE (podendo escolher qual preservar no painel; caso não escolha, o sistema mantém provisoriamente o dinâmico com maior volume de scans nos últimos 30 dias, desempatado pelo mais antigo).</li>
              <li>Os demais QR Codes dinâmicos excedentes ficam pausados em estado neutro de indisponibilidade, sem exclusão de dados e sem exibição de informações do titular ou assinatura, sendo reativados automaticamente em caso de novo upgrade.</li>
              <li>A <strong>Campainha Inteligente</strong> é exclusiva das assinaturas ativas <strong>PRO</strong> e <strong>BUSINESS</strong>. Em caso de vencimento ou downgrade para o plano FREE, novas chamadas públicas são bloqueadas em estado neutro de indisponibilidade, preservando integralmente o QR Code, moradores e histórico cadastrados, com reativação automática ao retornar para PRO ou BUSINESS sem necessidade de recriar ou reimprimir.</li>
              <li>QR Codes estáticos já criados acima do limite de 5 continuam funcionando normalmente, ficando bloqueadas apenas novas criações estáticas até que o total ativo fique abaixo de 5.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">4. Pagamentos e Garantia de 7 Dias</h2>
            <p>
              Os pagamentos são processados de forma criptografada pelo <strong>Mercado Pago</strong> via Pix ou cartão de crédito, sempre sem cobrança automática recorrente não solicitada.
            </p>
            <p>
              Nos termos do art. 49 do Código de Defesa do Consumidor e da garantia comercial do QR MASTER, o usuário autenticado pode solicitar o cancelamento com reembolso integral diretamente no painel em <strong>até 7 (sete) dias corridos</strong> a partir da confirmação do pagamento aprovado mais recente. O pedido é registrado no sistema (bloqueando duplicidades para o mesmo pagamento), confirmado por e-mail e encaminhado à equipe financeira (<a href="mailto:qrmasterdigital@gmail.com" className="text-blue-400 hover:underline">qrmasterdigital@gmail.com</a>). A conferência e devolução no Mercado Pago são executadas manualmente em até <strong>2 (dois) dias úteis</strong>, seguindo o prazo de compensação do Pix ou da operadora do cartão; o retorno da conta ao plano FREE ocorre após a confirmação do reembolso.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">5. Uso Aceitável</h2>
            <p>
              É expressamente proibido utilizar o QR MASTER para veicular, redirecionar ou distribuir conteúdo malicioso (phishing, malware), fraudulentos, difamatórios, materiais que violem direitos de propriedade intelectual ou leis em vigor no Brasil. Contas identificadas em atividades ilícitas serão imediatamente suspensas sem reembolso.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">6. Contato e Suporte</h2>
            <p>
              Dúvidas ou solicitações relacionadas a estes Termos de Uso podem ser enviadas diretamente ao suporte comercial oficial da Master Digital pelo WhatsApp:{" "}
              <a
                href="https://wa.me/5531985029353?text=Ol%C3%A1!%20Gostaria%20de%20esclarecer%20d%C3%BAvidas%20sobre%20os%20Termos%20de%20Uso%20do%20QR%20MASTER."
                target="_blank"
                rel="noopener noreferrer"
                className="text-cyan-400 hover:underline font-semibold"
              >
                +55 31 98502-9353
              </a>.
            </p>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 py-6 px-6 text-center text-xs text-slate-500 space-y-2">
        <p>QR MASTER é uma marca de Carlos Wagner Ferreira, CNPJ 51.876.968/0001-17.</p>
        <p>© 2026 QR MASTER • qrmasterdigital.com • Suporte: qrmasterdigital@gmail.com</p>
        <p>
          <CookiePreferencesButton className="text-slate-400 hover:text-cyan-400 underline transition-colors cursor-pointer" />
        </p>
      </footer>
    </div>
  );
}
