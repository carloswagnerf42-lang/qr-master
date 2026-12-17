/**
 * Controlador de Abertura de Portão Eletrônico (Gate Controller)
 * 
 * POLÍTICA DE SEGURANÇA - FASE 1:
 * O acionamento físico do portão está ESTRITAMENTE DESABILITADO.
 * Nenhuma chamada à API ou autorização verbal poderá disparar comandos elétricos,
 * relés ou webhooks automáticos nesta etapa do produto.
 */

export interface GateActionResponse {
  allowed: boolean;
  status: "DISABLED_PHASE_1" | "UNAUTHORIZED" | "SUCCESS" | "FAILED";
  message: string;
}

export class GateController {
  /**
   * Avalia e executa a tentativa de acionamento do portão.
   * Sempre bloqueado de forma fail-safe na Fase 1.
   */
  static async requestGateOpen(
    doorbellId: string,
    residentId: string
  ): Promise<GateActionResponse> {
    return {
      allowed: false,
      status: "DISABLED_PHASE_1",
      message:
        "O acionamento eletrônico de portão está desabilitado na Fase 1 por política de segurança.",
    };
  }

  /**
   * Informa o status de suporte da campainha para controle de portão.
   */
  static isGateControlSupported(): boolean {
    return false;
  }
}
