"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Settings,
  User,
  Palette,
  Bell,
  Shield,
  CreditCard,
  Check,
  Sparkles,
  Loader2,
  Lock,
  LogOut,
  Trash2,
  AlertTriangle,
  Upload,
  Mail,
  Info,
  KeyRound,
  ExternalLink,
  Copy,
  CheckCircle2,
  Zap,
  ArrowRight,
  RefreshCw,
  X,
  ChevronLeft,
  AlertCircle,
  MessageCircle,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useToast } from "@/components/ui/Toast";
import { calculateAnnualDiscountPercent } from "@/lib/permissions";
import { QRCodeRenderer } from "@/components/qr/QRCodeRenderer";
import { useSearchParams } from "next/navigation";
import {
  trackUpgradeIntent,
  trackBeginCheckout,
  trackPurchaseCompleted,
  trackRefundRequested,
} from "@/lib/analytics";
import {
  clearPendingPlanSelection,
  parseBillingCycle,
  parsePlanCode,
} from "@/lib/plan-catalog";

function SettingsContent() {
  const toast = useToast();
  const searchParams = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<
    "account" | "appearance" | "notifications" | "privacy" | "security" | "plan"
  >(() => {
    if (typeof window !== "undefined") {
      const urlTab = new URLSearchParams(window.location.search).get("tab");
      if (urlTab === "plan") return "plan";
      if (urlTab && ["account", "appearance", "notifications", "privacy", "security"].includes(urlTab)) {
        return urlTab as any;
      }
    }
    return "account";
  });

  const [loading, setLoading] = useState(true);

  // 1. User account state
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [userCompany, setUserCompany] = useState("");
  const [userPhone, setUserPhone] = useState("");
  const [userAvatarUrl, setUserAvatarUrl] = useState<string | null>(null);
  const [userRole, setUserRole] = useState("USER");
  const [userPlan, setUserPlan] = useState<{
    id: string;
    name: string;
    displayName: string;
    priceMonth: number;
    priceYear?: number;
    maxQRCodes: number;
    dynamicQRs: boolean;
    analytics: boolean;
    exportSvg: boolean;
    exportPdf: boolean;
    customLogo: boolean;
    campaigns: boolean;
  } | null>(null);
  const [billingCycle, setBillingCycle] = useState<"month" | "year">("month");
  const [availablePlans, setAvailablePlans] = useState<any[]>([]);
  const [usage, setUsage] = useState<{
    qrCodes: number;
    maxQRCodes: number;
    remainingQRCodes: number;
    totalQrCodes?: number;
    activeStaticCount?: number;
    activeDynamicCount?: number;
    maxStaticQRs?: number;
    maxDynamicQRs?: number | null;
    analyticsTier?: "basic" | "full";
    isYearly?: boolean;
    currentMonthStart?: string | Date | null;
    currentMonthEnd?: string | Date | null;
  } | null>(null);
  const [subscription, setSubscription] = useState<{
    id?: string;
    status: string;
    gateway?: string;
    lastPaymentId?: string | null;
    lastPaidAt?: string | null;
    lastBillingCycle?: string | null;
    currentPeriodStart?: string;
    currentPeriodEnd?: string;
    cancelAtPeriodEnd?: boolean;
    canceledAt?: string | null;
    isActive?: boolean;
    hasCustomerPortal?: boolean;
  } | null>(null);
  const [refundInfo, setRefundInfo] = useState<{
    eligible: boolean;
    withinSevenDays: boolean;
    lastPaymentId: string | null;
    lastPaidAt: string | null;
    deadlineAt: string | null;
    latestRequest: { id: string; status: string; requestedAt?: string; createdAt?: string } | null;
  } | null>(null);
  const [showRefundForm, setShowRefundForm] = useState(false);
  const [refundReason, setRefundReason] = useState("");
  const [requestingRefund, setRequestingRefund] = useState(false);
  const autoCheckoutHandledRef = useRef(false);
  const [startingCheckout] = useState<string | null>(null);
  const [openingPortal, setOpeningPortal] = useState(false);

  // Estados do Modal de Checkout com 2 Opções (Pix Interno vs Cartão Mercado Pago)
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [selectedPlanForCheckout, setSelectedPlanForCheckout] = useState<"PRO" | "BUSINESS">("PRO");
  const [checkoutStep, setCheckoutStep] = useState<"select" | "pix" | "success">("select");
  const [generatingPix, setGeneratingPix] = useState(false);
  const [redirectingCard, setRedirectingCard] = useState(false);
  const [pixData, setPixData] = useState<{
    paymentId: string | number;
    qrCodeText: string;
    qrCodeBase64: string;
    price: number;
    planName: string;
  } | null>(null);
  const [checkingPix, setCheckingPix] = useState(false);
  const [copiedPix, setCopiedPix] = useState(false);
  const [pixError, setPixError] = useState<{
    message: string;
    isPixKeyMissing?: boolean;
    canFallback?: boolean;
  } | null>(null);

  // Saving spinners
  const [savingAccount, setSavingAccount] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  // 2. Settings preferences state (carregados do banco)
  const [notifyScans, setNotifyScans] = useState(true);
  const [notifyWeekly, setNotifyWeekly] = useState(true);
  const [notifyLimits, setNotifyLimits] = useState(true);
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [whatsappRemindersEnabled, setWhatsappRemindersEnabled] = useState(false);
  const [retentionDays, setRetentionDays] = useState(365);
  const [consent, setConsent] = useState(true);
  const [language, setLanguage] = useState("pt-BR");

  // 3. Password change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // 4. Delete account state
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmationText, setDeleteConfirmationText] = useState("");

  // Carrega os dados reais do usuário autenticado e suas configurações
  const loadUserData = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    try {
      const res = await fetch("/api/auth/me", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          setUserName(data.user.name || "");
          setUserEmail(data.user.email || "");
          setUserCompany(data.user.company || "");
          setUserPhone(data.user.phone || "");
          setUserAvatarUrl(data.user.avatarUrl || null);
          setUserRole(data.user.role || "USER");

          if (data.plan) {
            setUserPlan(data.plan);
          }
          if (data.availablePlans) {
            setAvailablePlans(data.availablePlans);
          }
          if (data.usage) {
            setUsage(data.usage);
          }
          if (data.capabilities) {
            setWhatsappRemindersEnabled(Boolean(data.capabilities.whatsappRemindersEnabled));
          }

          // Popula preferências reais do UserSettings
          if (data.user.settings) {
            setNotifyScans(data.user.settings.notifyNewScans ?? true);
            setNotifyWeekly(data.user.settings.notifyWeeklyReport ?? true);
            setNotifyLimits(data.user.settings.notifyLimitAlert ?? true);
            setWhatsappConsent(data.user.settings.whatsappConsent ?? false);
            setConsent(data.user.settings.analyticsConsent ?? true);
            setRetentionDays(data.user.settings.dataRetentionDays ?? 365);
            setLanguage(data.user.settings.language || "pt-BR");
          }
        }
      }

      // Carrega status detalhado de assinatura e planos disponíveis
      try {
        const billingRes = await fetch("/api/billing/subscription", {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        });
        if (billingRes.ok) {
          const billingData = await billingRes.json();
          if (billingData.subscription) {
            setSubscription(billingData.subscription);
          }
          if (billingData.plan) {
            setUserPlan(billingData.plan);
          }
          if (billingData.availablePlans && billingData.availablePlans.length > 0) {
            setAvailablePlans(billingData.availablePlans);
          }
          if (billingData.usage) {
            setUsage(billingData.usage);
          }
          if (billingData.refund !== undefined) {
            setRefundInfo(billingData.refund);
          }
        }
      } catch {
        // Fallback para rota pública de planos caso assinatura falhe
        try {
          const plansRes = await fetch("/api/plans", {
            cache: "no-store",
            headers: { "Cache-Control": "no-cache" },
          });
          if (plansRes.ok) {
            const plansData = await plansRes.json();
            if (plansData.plans && plansData.plans.length > 0) {
              setAvailablePlans(plansData.plans);
            }
          }
        } catch {
          // Silencioso
        }
      }
    } catch (err) {
      console.error("Erro ao carregar dados do usuário:", err);
    } finally {
      if (isInitial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUserData(true);

    const handleWindowFocus = () => {
      loadUserData(false);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        loadUserData(false);
      }
    };

    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [loadUserData]);

  // Recarrega dados sempre que o usuário clica na aba de Planos
  useEffect(() => {
    if (activeTab === "plan") {
      loadUserData(false);
    }
  }, [activeTab, loadUserData]);

  // Tratamento de URLs de retorno de pagamento, autoCheckout pós-cadastro e seleção de aba
  useEffect(() => {
    const query = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const tab = searchParams?.get("tab") || query?.get("tab") || null;
    const payment = searchParams?.get("payment") || query?.get("payment") || null;
    const rawPlan = searchParams?.get("plan") || query?.get("plan") || null;
    const rawCycle = searchParams?.get("cycle") || query?.get("cycle") || null;
    const autoCheckout = searchParams?.get("autoCheckout") || query?.get("autoCheckout") || null;

    const validTabs: Array<"account" | "appearance" | "notifications" | "privacy" | "security" | "plan"> = [
      "account",
      "appearance",
      "notifications",
      "privacy",
      "security",
      "plan",
    ];

    if (tab === "plan" || payment || autoCheckout === "1") {
      setActiveTab("plan");
    } else if (tab && validTabs.includes(tab as any)) {
      setActiveTab(tab as any);
    }

    if (rawCycle) {
      setBillingCycle(parseBillingCycle(rawCycle));
    }

    if (autoCheckout === "1" && rawPlan && !autoCheckoutHandledRef.current && !loading) {
      const targetPlan = parsePlanCode(rawPlan);
      const targetCycle = parseBillingCycle(rawCycle);
      if (targetPlan === "PRO" || targetPlan === "BUSINESS") {
        autoCheckoutHandledRef.current = true;
        setBillingCycle(targetCycle);
        setSelectedPlanForCheckout(targetPlan);
        setCheckoutStep("select");
        setPixData(null);
        setPixError(null);
        setCheckoutModalOpen(true);
        clearPendingPlanSelection();
        trackUpgradeIntent({
          plan_tier: targetPlan.toLowerCase() as "pro" | "business",
          billing_cycle: targetCycle === "year" ? "annual" : "monthly",
        });
      }
    }

    if (payment === "success") {
      toast.success(
        "Pagamento Confirmado!",
        "Seu plano foi atualizado com sucesso! Aproveite todos os recursos."
      );
      clearPendingPlanSelection();
      loadUserData(true);
      if (typeof window !== "undefined") {
        window.history.replaceState({}, "", window.location.pathname + "?tab=plan");
      }
    } else if (payment === "canceled") {
      toast.info(
        "Pagamento não concluído",
        "O pagamento foi cancelado ou aguarda conclusão. Caso precise de ajuda, entre em contato."
      );
      if (typeof window !== "undefined") {
        window.history.replaceState({}, "", window.location.pathname + "?tab=plan");
      }
    }
  }, [searchParams, loadUserData, toast, loading]);

  // Preço do plano selecionado para o modal de checkout
  const getSelectedPlanPrice = () => {
    const proPlan = availablePlans.find((p) => p.name === "PRO");
    const bizPlan = availablePlans.find((p) => p.name === "BUSINESS");
    if (selectedPlanForCheckout === "PRO") {
      if (billingCycle === "year") {
        return proPlan?.priceYear !== undefined ? Number(proPlan.priceYear) : 99.00;
      }
      return proPlan?.priceMonth !== undefined ? Number(proPlan.priceMonth) : 19.90;
    } else {
      if (billingCycle === "year") {
        return bizPlan?.priceYear !== undefined ? Number(bizPlan.priceYear) : 199.00;
      }
      return bizPlan?.priceMonth !== undefined ? Number(bizPlan.priceMonth) : 29.90;
    }
  };

  // Abertura e fechamento do Modal de Checkout com 2 opções
  const handleOpenCheckoutModal = (planName: "PRO" | "BUSINESS") => {
    setSelectedPlanForCheckout(planName);
    setCheckoutStep("select");
    setPixData(null);
    setPixError(null);
    setCopiedPix(false);
    setCheckoutModalOpen(true);
    trackUpgradeIntent({
      plan_tier: planName.toLowerCase() as "pro" | "business",
      billing_cycle: billingCycle === "year" ? "annual" : "monthly",
    });
  };

  const handleCloseCheckoutModal = () => {
    setCheckoutModalOpen(false);
    setCheckoutStep("select");
    setPixData(null);
    setPixError(null);
    setCopiedPix(false);
  };

  const handleUpgrade = (planName: "PRO" | "BUSINESS") => {
    handleOpenCheckoutModal(planName);
  };

  // 1. Iniciar Pagamento Pix (Checkout Interno no site)
  const handleSelectPix = async () => {
    setGeneratingPix(true);
    setPixError(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planName: selectedPlanForCheckout,
          billingCycle,
          paymentMethod: "pix",
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setPixData({
          paymentId: data.paymentId,
          qrCodeText: data.qrCodeText,
          qrCodeBase64: data.qrCodeBase64,
          price: data.price,
          planName: data.planName,
        });
        setCheckoutStep("pix");
        const planTier = selectedPlanForCheckout.toLowerCase() as "pro" | "business";
        const cycle = billingCycle === "year" ? "annual" : "monthly";
        trackBeginCheckout({
          currency: "BRL",
          value: getSelectedPlanPrice(),
          items: [
            {
              item_id: `${planTier}_${cycle}`,
              item_name: `QR MASTER ${selectedPlanForCheckout} ${billingCycle === "year" ? "Anual" : "Mensal"}`,
            },
          ],
        });
      } else {
        const errorMsg = data.error || "Não foi possível gerar a cobrança Pix.";
        setPixError({
          message: errorMsg,
          isPixKeyMissing: data.isPixKeyMissing,
          canFallback: data.canFallbackToCheckoutPro ?? true,
        });
        toast.error("Aviso Mercado Pago", errorMsg);
      }
    } catch {
      toast.error("Erro de conexão", "Falha ao se comunicar com o servidor de pagamentos.");
    } finally {
      setGeneratingPix(false);
    }
  };

  // 2. Iniciar Pagamento com Cartão (Redirecionamento Mercado Pago)
  const handleSelectCard = async () => {
    setRedirectingCard(true);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planName: selectedPlanForCheckout,
          billingCycle,
          paymentMethod: "card",
          gateway: "mercadopago",
        }),
      });
      const data = await res.json();
      if (res.ok && data.checkoutUrl) {
        const planTier = selectedPlanForCheckout.toLowerCase() as "pro" | "business";
        const cycle = billingCycle === "year" ? "annual" : "monthly";
        trackBeginCheckout({
          currency: "BRL",
          value: getSelectedPlanPrice(),
          items: [
            {
              item_id: `${planTier}_${cycle}`,
              item_name: `QR MASTER ${selectedPlanForCheckout} ${billingCycle === "year" ? "Anual" : "Mensal"}`,
            },
          ],
        });
        window.location.href = data.checkoutUrl;
      } else {
        toast.error("Erro no checkout", data.error || "Não foi possível abrir o checkout de cartão.");
        setRedirectingCard(false);
      }
    } catch {
      toast.error("Erro de conexão", "Falha ao conectar com o servidor.");
      setRedirectingCard(false);
    }
  };

  // Polling automático de confirmação do Pix (a cada 3s enquanto aguarda na tela de Pix)
  useEffect(() => {
    if (!checkoutModalOpen || checkoutStep !== "pix" || !pixData?.paymentId) return;

    let active = true;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/billing/mercadopago/status?paymentId=${pixData.paymentId}`, {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        });
        if (res.ok && active) {
          const data = await res.json();
          if (data.isApproved) {
            clearInterval(interval);
            setCheckoutStep("success");
            clearPendingPlanSelection();
            trackPurchaseCompleted({
              value: pixData.price || getSelectedPlanPrice(),
              transaction_id: String(pixData.paymentId),
              plan_tier: selectedPlanForCheckout.toLowerCase() as "pro" | "business",
              billing_cycle: billingCycle === "year" ? "annual" : "monthly",
            });
            loadUserData(true);
            toast.success("Pagamento Confirmado!", "Seu plano foi ativado com sucesso!");
          }
        }
      } catch {
        // Ignora falhas de rede transitórias no polling
      }
    }, 3000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [checkoutModalOpen, checkoutStep, pixData?.paymentId, loadUserData, toast]);

  // Consulta manual pelo botão "Já realizei o pagamento"
  const handleCheckPixManual = async () => {
    if (!pixData?.paymentId) return;
    setCheckingPix(true);
    try {
      const res = await fetch(`/api/billing/mercadopago/status?paymentId=${pixData.paymentId}`, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      const data = await res.json();
      if (res.ok && data.isApproved) {
        setCheckoutStep("success");
        clearPendingPlanSelection();
        trackPurchaseCompleted({
          value: pixData.price || getSelectedPlanPrice(),
          transaction_id: String(pixData.paymentId),
          plan_tier: selectedPlanForCheckout.toLowerCase() as "pro" | "business",
          billing_cycle: billingCycle === "year" ? "annual" : "monthly",
        });
        loadUserData(true);
        toast.success("Pagamento Confirmado!", "Seu plano foi ativado com sucesso!");
      } else {
        toast.info(
          "Aguardando confirmação",
          "O pagamento ainda está sendo processado pelo banco. Aguarde alguns instantes."
        );
      }
    } catch {
      toast.error("Erro de conexão", "Falha ao consultar status do Pix.");
    } finally {
      setCheckingPix(false);
    }
  };

  const handleCopyPix = () => {
    if (!pixData?.qrCodeText) return;
    navigator.clipboard.writeText(pixData.qrCodeText);
    setCopiedPix(true);
    toast.success("Código Copiado!", "Código Pix Copia-e-Cola copiado com sucesso!");
    setTimeout(() => setCopiedPix(false), 3000);
  };

  const handleOpenPortal = async () => {
    setOpeningPortal(true);
    try {
      const res = await fetch("/api/billing/portal", {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.portalUrl) {
        window.location.href = data.portalUrl;
      } else {
        toast.error("Portal indisponível", data.error || "Não foi possível abrir o portal de faturamento.");
      }
    } catch {
      toast.error("Erro de conexão", "Falha ao conectar com o portal de faturamento.");
    } finally {
      setOpeningPortal(false);
    }
  };

  const handleRequestRefund = async () => {
    setRequestingRefund(true);
    try {
      const res = await fetch("/api/billing/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: refundReason.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Não foi possível registrar", data.error || "Tente novamente ou fale com o suporte.");
        return;
      }
      toast.success(
        "Solicitação de reembolso registrada",
        "Enviamos a confirmação por e-mail. O reembolso manual no Mercado Pago ocorre em até 2 dias úteis."
      );
      if (userPlan?.name === "PRO" || userPlan?.name === "BUSINESS") {
        trackRefundRequested(userPlan.name.toLowerCase() as "pro" | "business");
      }
      setShowRefundForm(false);
      setRefundReason("");
      await loadUserData(false);
    } catch {
      toast.error("Erro de conexão", "Falha ao registrar solicitação de reembolso.");
    } finally {
      setRequestingRefund(false);
    }
  };

  // 1. Salvar Dados da Conta (Nome, E-mail, Empresa, Telefone, Avatar)
  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAccount(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: userName,
          email: userEmail,
          company: userCompany,
          phone: userPhone,
          avatarUrl: userAvatarUrl,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        toast.success("Conta atualizada!", "Seus dados foram salvos com sucesso no banco de dados.");
      } else {
        toast.error("Erro ao salvar", data.error || "Não foi possível atualizar seus dados.");
      }
    } catch {
      toast.error("Erro de conexão", "Falha na comunicação com o servidor.");
    } finally {
      setSavingAccount(false);
    }
  };

  // Upload de Foto / Avatar
  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) {
      toast.error("Formato não suportado", "Utilize imagens nos formatos PNG, JPEG ou WEBP.");
      return;
    }

    setUploadingAvatar(true);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", "logos");

      const uploadRes = await fetch("/api/storage/upload", {
        method: "POST",
        body: formData,
      });

      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) {
        toast.error("Falha no upload", uploadData.error || "Não foi possível enviar a imagem.");
        setUploadingAvatar(false);
        return;
      }

      // Atualiza no usuário imediatamente
      const newAvatarUrl = uploadData.downloadUrl || uploadData.url;
      setUserAvatarUrl(newAvatarUrl);

      const meRes = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarUrl: newAvatarUrl }),
      });

      if (meRes.ok) {
        toast.success("Foto atualizada!", "Sua foto de perfil foi salva com sucesso.");
      }
    } catch (err) {
      console.error(err);
      toast.error("Erro", "Erro ao fazer upload da imagem.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  // 2. Salvar Notificações (UserSettings persistente)
  const handleSaveNotifications = async () => {
    setSavingPreferences(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: {
            notifyNewScans: notifyScans,
            notifyWeeklyReport: notifyWeekly,
            notifyLimitAlert: notifyLimits,
            ...(whatsappRemindersEnabled ? { whatsappConsent } : {}),
          },
        }),
      });

      const data = await res.json();
      if (res.ok) {
        toast.success("Notificações salvas!", "Suas preferências foram persistidas com sucesso no banco de dados.");
      } else {
        toast.error("Erro ao salvar", data.error || "Falha ao salvar configurações.");
      }
    } catch {
      toast.error("Erro de conexão", "Falha de conexão com o servidor.");
    } finally {
      setSavingPreferences(false);
    }
  };

  // 3. Salvar Privacidade & LGPD (UserSettings persistente)
  const handleSavePrivacy = async () => {
    setSavingPrivacy(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: {
            dataRetentionDays: Number(retentionDays),
            analyticsConsent: consent,
          },
        }),
      });

      const data = await res.json();
      if (res.ok) {
        toast.success("Política atualizada!", "Período de retenção e consentimento salvos com sucesso.");
      } else {
        toast.error("Erro ao salvar", data.error || "Falha ao atualizar privacidade.");
      }
    } catch {
      toast.error("Erro de conexão", "Falha de conexão com o servidor.");
    } finally {
      setSavingPrivacy(false);
    }
  };

  // 4. Salvar Idioma & Aparência
  const handleSaveAppearance = async () => {
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: { language },
        }),
      });
      if (res.ok) {
        toast.success("Preferência salva!", "Idioma preferencial atualizado no seu perfil.");
      }
    } catch {
      toast.error("Erro", "Não foi possível salvar o idioma.");
    }
  };

  // 5. Alteração Segura de Senha
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword || !confirmPassword) {
      toast.error("Campos obrigatórios", "Preencha todos os campos de senha.");
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error("Senhas não coincidem", "A nova senha e a confirmação estão diferentes.");
      return;
    }

    if (newPassword.length < 6) {
      toast.error("Senha curta", "A nova senha deve ter no mínimo 6 caracteres.");
      return;
    }

    setSavingPassword(true);
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });

      const data = await res.json();
      if (res.ok) {
        toast.success("Senha atualizada!", "Sua senha de acesso foi alterada com sucesso.");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        toast.error("Erro ao alterar senha", data.error || "Verifique a senha atual informada.");
      }
    } catch {
      toast.error("Erro de conexão", "Não foi possível comunicar com o servidor.");
    } finally {
      setSavingPassword(false);
    }
  };

  // 6. Exclusão Segura de Conta
  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePassword) {
      toast.error("Senha obrigatória", "Informe sua senha atual para confirmar a exclusão.");
      return;
    }

    if (deleteConfirmationText !== "EXCLUIR") {
      toast.error("Confirmação obrigatória", "Digite a palavra 'EXCLUIR' exatamente em maiúsculas.");
      return;
    }

    setDeletingAccount(true);
    try {
      const res = await fetch("/api/auth/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: deletePassword,
          confirmationText: deleteConfirmationText,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        toast.success("Conta excluída", "Sua conta e dados foram removidos definitivamente.");
        window.location.href = "/register";
      } else {
        toast.error("Erro ao excluir", data.error || "Não foi possível excluir a conta.");
        setDeletingAccount(false);
      }
    } catch {
      toast.error("Erro de conexão", "Falha de comunicação.");
      setDeletingAccount(false);
    }
  };

  // 7. Logout Oficial
  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.href = "/login";
    } catch {
      window.location.href = "/login";
    }
  };

  return (
    <div>
      <Header
        title="Configurações da Plataforma"
        subtitle="Gerencie seus dados pessoais, preferências, segurança, limites e plano contratado"
      />

      <div className="p-4 sm:p-8 max-w-5xl mx-auto space-y-6">
        {/* Abas */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 space-x-2 text-xs sm:text-sm font-semibold overflow-x-auto">
          <button
            onClick={() => setActiveTab("account")}
            className={`pb-3 px-3 border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === "account"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <User className="w-4 h-4" />
            <span>Conta</span>
          </button>

          <button
            onClick={() => setActiveTab("appearance")}
            className={`pb-3 px-3 border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === "appearance"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Palette className="w-4 h-4" />
            <span>Aparência & Idioma</span>
          </button>

          <button
            onClick={() => setActiveTab("notifications")}
            className={`pb-3 px-3 border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === "notifications"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Bell className="w-4 h-4" />
            <span>Notificações</span>
          </button>

          <button
            onClick={() => setActiveTab("privacy")}
            className={`pb-3 px-3 border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === "privacy"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Privacidade & LGPD</span>
          </button>

          <button
            onClick={() => setActiveTab("security")}
            className={`pb-3 px-3 border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === "security"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Lock className="w-4 h-4" />
            <span>Segurança & Acesso</span>
          </button>

          <button
            onClick={() => setActiveTab("plan")}
            className={`pb-3 px-3 border-b-2 transition-colors whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === "plan"
                ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>Plano & Limites</span>
          </button>
        </div>

        {/* CONTEÚDO DAS SEÇÕES */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-6">
          {/* ================================================================ */}
          {/* ABA 1: CONTA & FOTO                                              */}
          {/* ================================================================ */}
          {activeTab === "account" && (
            <div className="space-y-6 max-w-xl">
              <div className="flex items-center gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="relative">
                  {userAvatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={userAvatarUrl}
                      alt={userName}
                      className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-600 text-white font-extrabold text-2xl flex items-center justify-center shadow-lg shadow-indigo-500/20">
                      {(userName || "U")[0]?.toUpperCase()}
                    </div>
                  )}
                  {uploadingAvatar && (
                    <div className="absolute inset-0 bg-black/60 rounded-2xl flex items-center justify-center">
                      <Loader2 className="w-5 h-5 text-white animate-spin" />
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">Foto de Perfil / Logo</h4>
                  <p className="text-xs text-slate-500 mb-2">PNG, JPG ou WEBP até 5MB</p>
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleAvatarUpload}
                    accept="image/png, image/jpeg, image/webp"
                    className="hidden"
                  />

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingAvatar}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{userAvatarUrl ? "Alterar Imagem" : "Carregar Foto"}</span>
                  </button>
                </div>
              </div>

              <form onSubmit={handleSaveAccount} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nome Completo
                  </label>
                  <input
                    type="text"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="Seu nome completo"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    E-mail de Acesso (Login)
                  </label>
                  <input
                    type="email"
                    value={userEmail}
                    onChange={(e) => setUserEmail(e.target.value)}
                    placeholder="seu.email@empresa.com"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    A alteração do e-mail atualiza imediatamente sua credencial de acesso ao sistema.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Empresa
                    </label>
                    <input
                      type="text"
                      value={userCompany}
                      onChange={(e) => setUserCompany(e.target.value)}
                      placeholder="Nome da sua empresa"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Telefone / WhatsApp
                    </label>
                    <input
                      type="text"
                      value={userPhone}
                      onChange={(e) => setUserPhone(e.target.value)}
                      placeholder="(11) 99999-9999"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={savingAccount}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-xs shadow-sm hover:bg-indigo-700 disabled:opacity-60 flex items-center gap-2"
                  >
                    {savingAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Salvar Dados da Conta</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* ================================================================ */}
          {/* ABA 2: APARÊNCIA & IDIOMA                                        */}
          {/* ================================================================ */}
          {activeTab === "appearance" && (
            <div className="space-y-6 max-w-xl">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Tema da Interface
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Alterne entre Modo Claro, Modo Escuro ou sincronize com as preferências do seu sistema.
                </p>
                <div className="pt-3">
                  <ThemeToggle />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Idioma da Plataforma
                </h3>
                <select
                  value={language}
                  onChange={(e) => {
                    setLanguage(e.target.value);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                >
                  <option value="pt-BR">Português (Brasil)</option>
                  <option value="en">English (US)</option>
                  <option value="es">Español</option>
                </select>
                <button
                  type="button"
                  onClick={handleSaveAppearance}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold text-xs shadow-sm hover:bg-indigo-700"
                >
                  Salvar Idioma Preferencial
                </button>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* ABA 3: NOTIFICAÇÕES (PERSISTÊNCIA REAL NO BANCO)                  */}
          {/* ================================================================ */}
          {activeTab === "notifications" && (
            <div className="space-y-4 max-w-xl">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Notificações e Alertas
              </h3>
              <p className="text-xs text-slate-500">
                Estas preferências são armazenadas no banco de dados e controlam os alertas emitidos pela plataforma.
              </p>
              <div className="space-y-3">
                <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs font-medium cursor-pointer">
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-200">Alertas de Novos Scans</p>
                    <p className="text-slate-400">Receba notificações quando seus códigos atingirem novos marcos de leitura.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifyScans}
                    onChange={(e) => setNotifyScans(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                </label>

                <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs font-medium cursor-pointer">
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-200">Relatório Semanal Consolidado</p>
                    <p className="text-slate-400">Resumo com total de scans, países e dispositivos de maior acesso.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifyWeekly}
                    onChange={(e) => setNotifyWeekly(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                </label>

                <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs font-medium cursor-pointer">
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-200">Alerta de Limite do Plano</p>
                    <p className="text-slate-400">Aviso preventivo quando estiver próximo do limite de QR Codes contratado.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifyLimits}
                    onChange={(e) => setNotifyLimits(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                </label>

                {whatsappRemindersEnabled && (
                  <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs font-medium cursor-pointer gap-3">
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">Avisos de Vencimento no WhatsApp</p>
                      <p className="text-slate-400">
                        Autorizo receber avisos em 7, 3, 1 e 0 dias antes do vencimento pelo WhatsApp cadastrado ({userPhone || "informe na aba Conta"}). Sem renovação automática.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={whatsappConsent}
                      onChange={(e) => setWhatsappConsent(e.target.checked)}
                      className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 shrink-0"
                    />
                  </label>
                )}
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleSaveNotifications}
                  disabled={savingPreferences}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-xs shadow-sm hover:bg-indigo-700 disabled:opacity-60 flex items-center gap-2"
                >
                  {savingPreferences && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Salvar Notificações no Banco</span>
                </button>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* ABA 4: PRIVACIDADE & LGPD (PERSISTÊNCIA REAL NO BANCO)            */}
          {/* ================================================================ */}
          {activeTab === "privacy" && (
            <div className="space-y-4 max-w-xl">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Privacidade & Conformidade LGPD
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                A plataforma QR MASTER não armazena dados de geolocalização exata nem IPs puros. Os endereços IP coletados nos escaneamentos são submetidos a hash anônimo (SHA-256) imediatamente.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Período de Retenção dos Dados de Acessos
                </label>
                <select
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                >
                  <option value={90}>90 dias</option>
                  <option value={180}>180 dias</option>
                  <option value={365}>365 dias (1 ano)</option>
                  <option value={730}>730 dias (2 anos)</option>
                </select>
              </div>

              <label className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-slate-700 dark:text-slate-300">
                  Autorizo o processamento analítico dos eventos de escaneamento para geração de gráficos estatísticos.
                </span>
              </label>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleSavePrivacy}
                  disabled={savingPrivacy}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-xs shadow-sm hover:bg-indigo-700 disabled:opacity-60 flex items-center gap-2"
                >
                  {savingPrivacy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Atualizar Política de Retenção</span>
                </button>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* ABA 5: SEGURANÇA, SENHA, LOGOUT E EXCLUSÃO DE CONTA              */}
          {/* ================================================================ */}
          {activeTab === "security" && (
            <div className="space-y-8 max-w-2xl">
              {/* Alterar Senha */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                  <KeyRound className="w-4 h-4 text-indigo-500" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Alteração Segura de Senha
                  </h3>
                </div>

                <form onSubmit={handleChangePassword} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Senha Atual
                    </label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Nova Senha
                      </label>
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Confirmar Nova Senha
                      </label>
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repita a nova senha"
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-xs shadow-sm hover:bg-indigo-700 disabled:opacity-60 flex items-center gap-2 mt-2"
                  >
                    {savingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Salvar Nova Senha</span>
                  </button>
                </form>
              </div>

              {/* Informação Técnica: Recuperação de Senha */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200">
                  <Info className="w-4 h-4 text-indigo-400" />
                  <span>Documentação: Recuperação de Senha por E-mail</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  Para habilitar o fluxo público de &quot;Esqueci minha senha&quot; em produção sem riscos de segurança,
                  é obrigatória a configuração de um provedor SMTP transacional (ex: Resend, Postmark ou SendGrid),
                  com geração de <strong>token criptográfico efêmero</strong> (32 bytes hex), <strong>expiração de 30 minutos</strong> e tela de confirmação com validação de hash.
                </p>
              </div>

              {/* Logout & Sessão */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">Encerrar Sessão</h4>
                  <p className="text-xs text-slate-500">Desconecta sua conta com segurança deste dispositivo.</p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sair da Conta</span>
                </button>
              </div>

              {/* Zona de Perigo: Exclusão de Conta */}
              <div className="pt-6 border-t border-red-500/20 space-y-3">
                <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-bold text-sm">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Zona de Perigo — Exclusão Definitiva de Conta</span>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  A exclusão de conta remove permanentemente todos os seus QR Codes gerados, métricas analíticas, arquivos físicos, campanhas e histórico de acessos. Esta operação não pode ser desfeita.
                </p>
                <button
                  type="button"
                  onClick={() => setIsDeleteModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-red-600/10 hover:bg-red-600/20 text-red-600 dark:text-red-400 border border-red-500/30 font-bold text-xs transition-colors flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Excluir Minha Conta Permanentemente</span>
                </button>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* ABA 6: PLANO & LIMITES REAIS DO USUÁRIO                          */}
          {/* ================================================================ */}
          {activeTab === "plan" && (
            <div className="space-y-6">
              <div className="p-6 rounded-2xl bg-gradient-to-r from-indigo-900 to-indigo-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
                <div>
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/30 text-indigo-300 text-[10px] font-extrabold uppercase">
                    Plano Ativo no Servidor
                  </span>
                  <h4 className="text-2xl font-extrabold mt-1">
                    {userPlan?.displayName || "Plano Free"}
                  </h4>
                  <p className="text-xs text-indigo-200 mt-1">
                    {userPlan?.dynamicQRs
                      ? "QR Codes dinâmicos com alteração de destino quando precisar e analytics completo."
                      : "QR Codes estáticos com personalização e exportação direta em alta resolução."}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-3xl font-extrabold">
                    R$ {Number(userPlan?.priceMonth ?? 0).toFixed(2).replace(".", ",")}
                  </span>
                  <span className="text-xs text-indigo-200 block">/mês</span>
                  {Number(userPlan?.priceYear ?? 0) > 0 && (
                    <span className="text-[11px] text-indigo-300 block">
                      ou R$ {Number(userPlan?.priceYear).toFixed(2).replace(".", ",")}/ano
                    </span>
                  )}
                </div>
              </div>

              {/* Medidor de Uso Real de QR Codes */}
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                {userPlan?.name === "FREE" ? (
                  <>
                    <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
                      <span>Vagas Ativas no Plano FREE:</span>
                      <span>
                        {usage?.activeDynamicCount ?? 0}/{usage?.maxDynamicQRs ?? 1} dinâmico • {usage?.activeStaticCount ?? 0}/{usage?.maxStaticQRs ?? 5} estáticos
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 space-y-1.5">
                        <div className="flex justify-between text-[11px] font-semibold">
                          <span>QR Dinâmico Ativo</span>
                          <span>{usage?.activeDynamicCount ?? 0} de {usage?.maxDynamicQRs ?? 1}</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className="h-full bg-cyan-500 rounded-full transition-all"
                            style={{ width: `${Math.min(100, ((usage?.activeDynamicCount ?? 0) / (usage?.maxDynamicQRs ?? 1)) * 100)}%` }}
                          />
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 space-y-1.5">
                        <div className="flex justify-between text-[11px] font-semibold">
                          <span>QR Estáticos Ativos</span>
                          <span>{usage?.activeStaticCount ?? 0} de {usage?.maxStaticQRs ?? 5}</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className="h-full bg-indigo-600 rounded-full transition-all"
                            style={{ width: `${Math.min(100, ((usage?.activeStaticCount ?? 0) / (usage?.maxStaticQRs ?? 5)) * 100)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      No FREE o limite funciona por vagas ativas: excluir um QR libera a respectiva vaga para criar outro.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
                      <span>Cota de Criação do Mês:</span>
                      <span>
                        {(usage?.maxQRCodes ?? userPlan?.maxQRCodes ?? 15) > 9999
                          ? "Criações Ilimitadas"
                          : `${usage?.qrCodes || 0} de ${usage?.maxQRCodes ?? userPlan?.maxQRCodes ?? 15} criados neste ciclo mensal`}
                      </span>
                    </div>
                    {(usage?.maxQRCodes ?? userPlan?.maxQRCodes ?? 15) <= 9999 && (
                      <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 rounded-full transition-all"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(((usage?.qrCodes || 0) / (usage?.maxQRCodes ?? userPlan?.maxQRCodes ?? 15)) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-slate-500">
                      <span>
                        {(usage?.maxQRCodes ?? userPlan?.maxQRCodes ?? 15) > 9999
                          ? "Você pode gerar quantos QR Codes precisar sem restrições mensais."
                          : `${usage?.remainingQRCodes !== undefined
                              ? usage.remainingQRCodes
                              : Math.max(0, (usage?.maxQRCodes ?? userPlan?.maxQRCodes ?? 15) - (usage?.qrCodes || 0))} QR(s) restantes no mês atual (não cumulativo; exclusões não devolvem cota).`}
                      </span>
                      <span>
                        {usage?.totalQrCodes !== undefined && `Total no acervo: ${usage.totalQrCodes} QR(s)`}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* Tabela de Recursos Liberados no seu Plano */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Recursos Habilitados no seu Plano ({userPlan?.displayName || userPlan?.name || "FREE"}):
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                    {/* Recursos efetivamente habilitados */}
                    {userPlan?.name === "FREE" ? (
                      <>
                        <div className="p-3 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                          <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            1 QR Dinâmico Gratuito (link editável)
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                          <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            5 QR Codes Estáticos Ativos
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                          <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            Analytics Básico (scans e horários)
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                          <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            Download PNG + Scans Ilimitados
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="p-3 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                          <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {userPlan?.name === "BUSINESS" ? "QR Codes Ilimitados" : "15 QR Codes por Mês"}
                          </span>
                        </div>
                        {userPlan?.dynamicQRs && (
                          <div className="p-3 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                            <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              QR Codes Dinâmicos
                            </span>
                          </div>
                        )}
                        {userPlan?.analytics && (
                          <div className="p-3 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                            <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              Gráficos de Analytics
                            </span>
                          </div>
                        )}
                        {userPlan?.exportSvg && (
                          <div className="p-3 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                            <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              Exportação em Vetor SVG
                            </span>
                          </div>
                        )}
                        {userPlan?.exportPdf && (
                          <div className="p-3 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                            <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              Exportação em PDF Vetorial
                            </span>
                          </div>
                        )}
                        {userPlan?.customLogo && (
                          <div className="p-3 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                            <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              Logotipo Central Customizado
                            </span>
                          </div>
                        )}
                        {userPlan?.campaigns && (
                          <div className="p-3 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                            <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              Campanhas Promocionais
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Recursos Bloqueados no Plano Atual / Disponíveis com Upgrade */}
                {userPlan?.name === "FREE" && (
                  <div className="space-y-2 pt-2">
                    <div className="flex items-center justify-between">
                      <h5 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Recursos Disponíveis com Upgrade:
                      </h5>
                      <span className="text-[10px] font-semibold text-indigo-500 uppercase tracking-wider">
                        Disponível no PRO e BUSINESS
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-2 opacity-75">
                        <div className="flex items-center gap-2">
                          <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                          <span className="text-slate-600 dark:text-slate-400">
                            Até 15 QR/mês ou Ilimitados
                          </span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400">
                          PRO
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-2 opacity-75">
                        <div className="flex items-center gap-2">
                          <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                          <span className="text-slate-600 dark:text-slate-400">
                            Analytics Completo (dispositivos/SO)
                          </span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400">
                          PRO
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-2 opacity-75">
                        <div className="flex items-center gap-2">
                          <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                          <span className="text-slate-600 dark:text-slate-400">
                            Exportação em Vetor SVG
                          </span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400">
                          PRO
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-2 opacity-75">
                        <div className="flex items-center gap-2">
                          <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                          <span className="text-slate-600 dark:text-slate-400">
                            Exportação em PDF Vetorial
                          </span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400">
                          PRO
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-2 opacity-75">
                        <div className="flex items-center gap-2">
                          <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                          <span className="text-slate-600 dark:text-slate-400">
                            Logotipo Central Customizado
                          </span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400">
                          PRO
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-2 opacity-75">
                        <div className="flex items-center gap-2">
                          <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                          <span className="text-slate-600 dark:text-slate-400">
                            Campanhas Promocionais
                          </span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400">
                          PRO
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {userPlan?.name === "PRO" && (
                  <div className="space-y-4 pt-2">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h5 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          Recursos Exclusivos do Plano BUSINESS:
                        </h5>
                        <span className="text-[10px] font-semibold text-indigo-500 uppercase tracking-wider">
                          Upgrade para Ilimitado
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-2 opacity-75">
                          <div className="flex items-center gap-2">
                            <Lock className="w-4 h-4 text-indigo-500 shrink-0" />
                            <span className="text-slate-600 dark:text-slate-400">
                              QR Codes Ilimitados sem cota mensal
                            </span>
                          </div>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                            BUSINESS
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Card de Upgrade Oficial PRO -> BUSINESS */}
                    {(() => {
                      const bizPlanData = availablePlans.find((p) => p.name === "BUSINESS");
                      const bizMonthPrice = bizPlanData?.priceMonth !== undefined ? Number(bizPlanData.priceMonth) : 29.90;
                      const bizYearPrice = bizPlanData?.priceYear !== undefined ? Number(bizPlanData.priceYear) : 199.00;
                      const bizDiscount = calculateAnnualDiscountPercent(bizMonthPrice, bizYearPrice);

                      return (
                        <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-br from-violet-500/5 via-indigo-500/5 to-transparent border border-violet-500/20 dark:border-violet-500/30 space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <span className="px-2.5 py-0.5 rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-400 text-[10px] font-extrabold uppercase tracking-wide">
                                Upgrade Disponível
                              </span>
                              <h4 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-1">
                                Fazer Upgrade para o Plano BUSINESS
                              </h4>
                              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                                Seus dias restantes do PRO serão preservados e adicionados ao período BUSINESS.
                              </p>
                            </div>

                            {/* Toggle Ciclo */}
                            <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800/90 rounded-xl border border-slate-200 dark:border-slate-700/80 self-start sm:self-auto shrink-0">
                              <button
                                type="button"
                                onClick={() => setBillingCycle("month")}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                  billingCycle === "month"
                                    ? "bg-white dark:bg-slate-900 text-violet-600 dark:text-violet-400 shadow-sm"
                                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                Mensal
                              </button>
                              <button
                                type="button"
                                onClick={() => setBillingCycle("year")}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                                  billingCycle === "year"
                                    ? "bg-violet-600 text-white shadow-sm"
                                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                <span>Anual</span>
                                {bizDiscount > 0 && (
                                  <span className="px-1.5 py-0.2 rounded text-[10px] bg-emerald-500 text-white font-extrabold tracking-tight">
                                    {bizDiscount}% OFF
                                  </span>
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="p-3.5 rounded-xl bg-violet-500/10 dark:bg-violet-950/40 border border-violet-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                            <div>
                              <span className="font-extrabold text-slate-900 dark:text-white block text-sm">
                                R$ {(billingCycle === "year" ? bizYearPrice : bizMonthPrice).toFixed(2).replace(".", ",")}
                                <span className="text-xs font-normal text-slate-500 ml-1">
                                  {billingCycle === "year" ? "/ano (preço único)" : "/mês"}
                                </span>
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                Acesso imediato a QR Codes ilimitados e módulos corporativos.
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleUpgrade("BUSINESS")}
                              disabled={startingCheckout !== null}
                              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs shadow-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-60 shrink-0"
                            >
                              {startingCheckout === "BUSINESS" ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <Sparkles className="w-4 h-4" />
                              )}
                              <span>
                                Fazer Upgrade para BUSINESS {billingCycle === "year" ? "Anual" : "Mensal"}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>

              {/* Detalhes da Assinatura & Gerenciamento Stripe */}
              {subscription && (
                <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-indigo-500" />
                        <h5 className="text-sm font-bold text-slate-900 dark:text-white">
                          Status da Assinatura
                        </h5>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                            subscription.status === "ACTIVE"
                              ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                              : subscription.status === "PAST_DUE"
                              ? "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                              : "bg-red-500/20 text-red-600 dark:text-red-400"
                          }`}
                        >
                          {subscription.status === "ACTIVE"
                            ? "Ativa"
                            : subscription.status === "PAST_DUE"
                            ? "Pagamento Pendente (Tolerância)"
                            : "Cancelada"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {subscription.cancelAtPeriodEnd
                          ? `Vigência encerrando em ${new Date(
                              subscription.currentPeriodEnd || Date.now()
                            ).toLocaleDateString("pt-BR")}. Sem renovação automática.`
                          : subscription.status === "PAST_DUE"
                          ? "Houve uma pendência na cobrança da sua assinatura."
                          : `Vencimento em ${new Date(
                              subscription.currentPeriodEnd || Date.now()
                            ).toLocaleDateString("pt-BR")} • Sem renovação automática (enviamos avisos por e-mail em 7, 3, 1 e 0 dias antes).`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(userPlan?.name === "PRO" || userPlan?.name === "BUSINESS") && (
                        <button
                          type="button"
                          onClick={() => handleUpgrade(userPlan.name as "PRO" | "BUSINESS")}
                          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-sm flex items-center gap-1.5 transition-colors"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Renovar plano</span>
                        </button>
                      )}

                      {subscription.hasCustomerPortal && (
                        <button
                          type="button"
                          onClick={handleOpenPortal}
                          disabled={openingPortal}
                          className="px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-indigo-600 dark:text-indigo-400 shadow-sm flex items-center gap-2 disabled:opacity-60 transition-colors"
                        >
                          {openingPortal ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ExternalLink className="w-3.5 h-3.5" />
                          )}
                          <span>Gerenciar Faturas & Cartão</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Garantia de 7 Dias — Solicitação de Reembolso Manual */}
              {refundInfo && (refundInfo.withinSevenDays || refundInfo.latestRequest) && (
                <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h5 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <Shield className="w-4 h-4 text-emerald-500" />
                        <span>Garantia de 7 Dias</span>
                      </h5>
                      <p className="text-xs text-slate-500 mt-1">
                        {refundInfo.lastPaidAt &&
                          `Pagamento em ${new Date(refundInfo.lastPaidAt).toLocaleDateString("pt-BR")} • Prazo da garantia até ${new Date(
                            refundInfo.deadlineAt || refundInfo.lastPaidAt
                          ).toLocaleDateString("pt-BR")}.`}
                      </p>
                    </div>
                    {refundInfo.latestRequest && (
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase self-start ${
                          refundInfo.latestRequest.status === "COMPLETED"
                            ? "bg-emerald-500/20 text-emerald-500"
                            : "bg-amber-500/20 text-amber-500"
                        }`}
                      >
                        {refundInfo.latestRequest.status === "COMPLETED"
                          ? "Reembolso Confirmado"
                          : "Solicitação Registrada (Em Análise)"}
                      </span>
                    )}
                  </div>

                  {refundInfo.latestRequest ? (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Sua solicitação para este pagamento foi registrada em{" "}
                      {new Date(refundInfo.latestRequest.requestedAt || refundInfo.latestRequest.createdAt || Date.now()).toLocaleDateString("pt-BR")}. A conferência e devolução no Mercado Pago são executadas em até <strong>2 dias úteis</strong>; o retorno ao plano FREE ocorre após a confirmação do reembolso.
                    </p>
                  ) : refundInfo.eligible ? (
                    <div className="space-y-3 pt-1">
                      {!showRefundForm ? (
                        <button
                          type="button"
                          onClick={() => setShowRefundForm(true)}
                          className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors"
                        >
                          Solicitar reembolso (Garantia de 7 dias)
                        </button>
                      ) : (
                        <div className="space-y-2.5 p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Motivo do pedido (opcional)
                          </label>
                          <textarea
                            rows={2}
                            value={refundReason}
                            onChange={(e) => setRefundReason(e.target.value)}
                            placeholder="Conte rapidamente o que faltou ou por que está solicitando o reembolso..."
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                          />
                          <p className="text-[11px] text-slate-500">
                            Confirmaremos por e-mail e executaremos a devolução no Mercado Pago em até 2 dias úteis.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={handleRequestRefund}
                              disabled={requestingRefund}
                              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-60"
                            >
                              {requestingRefund && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              <span>Confirmar Solicitação</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowRefundForm(false)}
                              className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              )}

              {/* Cards de Upgrade de Plano (quando no FREE ou sem assinatura ativa) */}
              {(!userPlan || userPlan.name === "FREE" || !subscription?.isActive) && (() => {
                const proPlanData = availablePlans.find((p) => p.name === "PRO");
                const bizPlanData = availablePlans.find((p) => p.name === "BUSINESS");

                const proMonthPrice = proPlanData?.priceMonth !== undefined ? Number(proPlanData.priceMonth) : 19.90;
                const proYearPrice = proPlanData?.priceYear !== undefined ? Number(proPlanData.priceYear) : 99.00;
                const proDiscount = calculateAnnualDiscountPercent(proMonthPrice, proYearPrice);

                const bizMonthPrice = bizPlanData?.priceMonth !== undefined ? Number(bizPlanData.priceMonth) : 29.90;
                const bizYearPrice = bizPlanData?.priceYear !== undefined ? Number(bizPlanData.priceYear) : 199.00;
                const bizDiscount = calculateAnnualDiscountPercent(bizMonthPrice, bizYearPrice);

                const maxDiscount = Math.max(proDiscount, bizDiscount);

                return (
                  <div className="space-y-4 pt-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
                      <div>
                        <h5 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          Faça Upgrade e Desbloqueie Todo o Potencial:
                        </h5>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {maxDiscount > 0
                            ? `Escolha entre cobrança mensal ou anual com até ${maxDiscount}% de economia.`
                            : "Escolha entre cobrança mensal ou anual."}
                        </p>
                      </div>

                      {/* Toggle Seletor Mensal / Anual */}
                      <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800/90 rounded-xl border border-slate-200 dark:border-slate-700/80 self-start sm:self-auto">
                        <button
                          type="button"
                          onClick={() => setBillingCycle("month")}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                            billingCycle === "month"
                              ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm"
                              : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                          }`}
                        >
                          Mensal
                        </button>
                        <button
                          type="button"
                          onClick={() => setBillingCycle("year")}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                            billingCycle === "year"
                              ? "bg-indigo-600 text-white shadow-sm"
                              : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                          }`}
                        >
                          <span>Anual</span>
                          {maxDiscount > 0 && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] bg-emerald-500 text-white font-extrabold tracking-tight">
                              Até {maxDiscount}% OFF
                            </span>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Card Plano PRO */}
                      <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border-2 border-indigo-600/60 dark:border-indigo-500/60 shadow-md flex flex-col justify-between space-y-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-[10px] font-extrabold uppercase">
                              Plano PRO
                            </span>
                            <span className="text-xs text-slate-400 font-medium">
                              {billingCycle === "year"
                                ? proDiscount > 0 ? `Anual (${proDiscount}% OFF)` : "Anual"
                                : "Mensal"}
                            </span>
                          </div>
                          <h4 className="text-xl font-extrabold text-slate-900 dark:text-white">
                            Plano PRO
                          </h4>
                          <div className="flex items-baseline gap-1">
                            <span className="text-3xl font-black text-slate-900 dark:text-white">
                              R$ {(billingCycle === "year" ? proYearPrice : proMonthPrice).toFixed(2).replace(".", ",")}
                            </span>
                            <span className="text-xs text-slate-500">
                              {billingCycle === "year"
                                ? `/ano (equiv. a R$ ${(proYearPrice / 12).toFixed(2).replace(".", ",")}/mês)`
                                : "/mês"}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 leading-relaxed">
                            Ideal para negócios, restaurantes e profissionais liberais que precisam de QR Codes dinâmicos com alteração de link quando precisar.
                          </p>
                          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 pt-2">
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-emerald-500" />
                              <span>Até <strong>{proPlanData?.maxQRCodes ?? 15} novos QR Codes/mês</strong> (cota mensal)</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-emerald-500" />
                              <span>Alteração de destino quando precisar (/q/code)</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-emerald-500" />
                              <span>Analytics completo + módulo de Campanhas</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-emerald-500" />
                              <span>Exportação em alta definição SVG e PDF para gráfica</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-emerald-500" />
                              <span>Inserção de Logotipo personalizado</span>
                            </li>
                          </ul>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleUpgrade("PRO")}
                          disabled={startingCheckout !== null}
                          className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                        >
                          {startingCheckout === "PRO" ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Sparkles className="w-4 h-4" />
                          )}
                          <span>
                            Assinar Plano PRO {billingCycle === "year" ? "Anual" : "Mensal"}
                          </span>
                        </button>
                      </div>

                      {/* Card Plano BUSINESS */}
                      <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between space-y-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="px-2.5 py-0.5 rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-400 text-[10px] font-extrabold uppercase">
                              Para Empresas
                            </span>
                            <span className="text-xs text-slate-400 font-medium">
                              {billingCycle === "year"
                                ? bizDiscount > 0 ? `Anual (${bizDiscount}% OFF)` : "Anual"
                                : "Mensal"}
                            </span>
                          </div>
                          <h4 className="text-xl font-extrabold text-slate-900 dark:text-white">
                            Plano BUSINESS
                          </h4>
                          <div className="flex items-baseline gap-1">
                            <span className="text-3xl font-black text-slate-900 dark:text-white">
                              R$ {(billingCycle === "year" ? bizYearPrice : bizMonthPrice).toFixed(2).replace(".", ",")}
                            </span>
                            <span className="text-xs text-slate-500">
                              {billingCycle === "year"
                                ? `/ano (equiv. a R$ ${(bizYearPrice / 12).toFixed(2).replace(".", ",")}/mês)`
                                : "/mês"}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 leading-relaxed">
                            Para redes, agências e franquias com alto volume de campanhas e gestão em grande escala.
                          </p>
                          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 pt-2">
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-emerald-500" />
                              <span><strong>{bizPlanData?.maxQRCodes && bizPlanData.maxQRCodes > 9999 ? "QR Codes Ilimitados" : `Até ${bizPlanData?.maxQRCodes ?? "Ilimitados"} QR Codes`}</strong></span>
                            </li>
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-emerald-500" />
                              <span>Todas as funcionalidades do plano PRO</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-emerald-500" />
                              <span>Módulo de Campanhas e Agrupamento</span>
                            </li>
                            <li className="flex items-center gap-2">
                              <Check className="w-4 h-4 text-emerald-500" />
                              <span>Exportação em lote e suporte prioritário</span>
                            </li>
                          </ul>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleUpgrade("BUSINESS")}
                          disabled={startingCheckout !== null}
                          className="w-full py-3 px-4 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold text-xs shadow-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                        >
                          {startingCheckout === "BUSINESS" ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Sparkles className="w-4 h-4" />
                          )}
                          <span>
                            Assinar Plano BUSINESS {billingCycle === "year" ? "Anual" : "Mensal"}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Canal de Atendimento / Suporte via WhatsApp */}
              {userPlan?.name === "PRO" || userPlan?.name === "BUSINESS" ? (
                <div className="p-5 rounded-2xl bg-emerald-500/5 dark:bg-emerald-950/20 border border-emerald-500/20 dark:border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-sm shadow-emerald-500/20">
                      <MessageCircle className="w-5 h-5" />
                    </div>
                    <div className="space-y-0.5">
                      <h5 className="text-sm font-bold text-slate-900 dark:text-white">
                        Suporte via WhatsApp
                      </h5>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Precisa de ajuda com sua conta ou seus QR Codes? Fale diretamente com o suporte.
                      </p>
                    </div>
                  </div>
                  <a
                    href="https://wa.me/5531985029353?text=Ol%C3%A1!%20Sou%20cliente%20do%20QR%20MASTER%20e%20preciso%20de%20ajuda."
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Falar com o suporte do QR MASTER pelo WhatsApp"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs transition-colors shrink-0"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Chamar no WhatsApp</span>
                  </a>
                </div>
              ) : (
                <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                      <MessageCircle className="w-5 h-5" />
                    </div>
                    <div className="space-y-0.5">
                      <h5 className="text-sm font-bold text-slate-900 dark:text-white">
                        Contato
                      </h5>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Dúvidas ou informações sobre os planos e recursos do QR MASTER?
                      </p>
                    </div>
                  </div>
                  <a
                    href="https://wa.me/5531985029353?text=Ol%C3%A1!%20Gostaria%20de%20tirar%20uma%20d%C3%BAvida%20sobre%20o%20QR%20MASTER."
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Falar com o QR MASTER pelo WhatsApp"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 text-white font-bold text-xs shadow-xs transition-colors shrink-0"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Falar pelo WhatsApp</span>
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* MODAL DE CONFIRMAÇÃO DE EXCLUSÃO DE CONTA                            */}
      {/* ==================================================================== */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
              <div className="w-10 h-10 rounded-xl bg-red-500/10 flex items-center justify-center border border-red-500/20">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Exclusão de Conta</h3>
                <p className="text-xs text-slate-500">Confirme para prosseguir</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Para sua segurança, informe sua senha e digite a palavra <strong>EXCLUIR</strong> em maiúsculas:
            </p>

            <form onSubmit={handleDeleteAccount} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Sua Senha de Acesso:
                </label>
                <input
                  type="password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Digite &quot;EXCLUIR&quot;:
                </label>
                <input
                  type="text"
                  value={deleteConfirmationText}
                  onChange={(e) => setDeleteConfirmationText(e.target.value)}
                  placeholder="EXCLUIR"
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-red-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsDeleteModalOpen(false)}
                  disabled={deletingAccount}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={deletingAccount}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-bold text-white shadow-sm flex items-center gap-1.5 disabled:opacity-50"
                >
                  {deletingAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Confirmar Exclusão</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ==================================================================== */}
      {/* MODAL DE CHECKOUT: 2 OPÇÕES (PIX INTERNO VS CARTÃO MERCADO PAGO)     */}
      {/* ==================================================================== */}
      {checkoutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-md sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[92vh]">
            {/* Top Bar com Título e Fechar */}
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {checkoutStep === "pix" && (
                  <button
                    type="button"
                    onClick={() => setCheckoutStep("select")}
                    className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors mr-1"
                    title="Voltar e escolher outro método"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {checkoutStep === "success"
                      ? "Assinatura Confirmada"
                      : checkoutStep === "pix"
                      ? "Pagamento via Pix Instantâneo"
                      : `Assinar Plano ${selectedPlanForCheckout}`}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {billingCycle === "year" ? "Plano anual — 365 dias de acesso" : "Plano mensal — 30 dias de acesso"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCloseCheckoutModal}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Corpo do Modal */}
            <div className="p-6 overflow-y-auto space-y-5">
              {/* PASSO 1: SELEÇÃO DE MÉTODO (PIX OU CARTÃO) */}
              {checkoutStep === "select" && (
                <div className="space-y-4">
                  {/* Card com Resumo do Valor */}
                  <div className="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50 flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                        Plano Selecionado
                      </span>
                      <h4 className="text-lg font-black text-slate-900 dark:text-white">
                        Plano {selectedPlanForCheckout}
                      </h4>
                    </div>
                    <div className="text-right">
                      <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
                        R$ {getSelectedPlanPrice().toFixed(2).replace(".", ",")}
                      </span>
                      <p className="text-[11px] text-slate-500">
                        {billingCycle === "year" ? "/ano" : "/mês"}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Como você prefere realizar o pagamento?
                  </p>

                  {/* ALERTA AMIGÁVEL DO MERCADO PAGO / PIX */}
                  {pixError && (
                    <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-3 animate-in fade-in-50 text-left">
                      <div className="flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200">
                            {pixError.isPixKeyMissing
                              ? "Chave Pix ausente na conta do Mercado Pago"
                              : "Aviso do Mercado Pago"}
                          </h4>
                          <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                            {pixError.message}
                          </p>
                        </div>
                      </div>

                      {pixError.canFallback && (
                        <div className="pt-2 border-t border-amber-500/20">
                          <button
                            type="button"
                            onClick={handleSelectCard}
                            disabled={redirectingCard}
                            className="w-full py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all"
                          >
                            {redirectingCard ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ExternalLink className="w-3.5 h-3.5" />}
                            <span>Continuar via Checkout Mercado Pago (Pix e Cartão)</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-3">
                    {/* OPÇÃO 1: PIX INSTANTÂNEO (INTERNO) */}
                    <button
                      type="button"
                      onClick={handleSelectPix}
                      disabled={generatingPix || redirectingCard}
                      className="w-full p-4 rounded-2xl border-2 border-emerald-500/60 dark:border-emerald-500/50 bg-emerald-50/40 dark:bg-emerald-950/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:border-emerald-500 transition-all text-left flex items-start justify-between gap-3 group relative overflow-hidden disabled:opacity-60"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="w-11 h-11 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-md shadow-emerald-500/30">
                          {generatingPix ? <Loader2 className="w-5 h-5 animate-spin" /> : <Zap className="w-5 h-5" />}
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                              Pix Instantâneo
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-white tracking-wide uppercase">
                              Sem sair do site
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            QR Code e Copia-e-Cola direto na tela. Ativação após a confirmação do pagamento pelo Mercado Pago.
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-3 group-hover:translate-x-1 transition-transform" />
                    </button>

                    {/* OPÇÃO 2: CARTÃO DE CRÉDITO (REDIRECIONAMENTO MERCADO PAGO) */}
                    <button
                      type="button"
                      onClick={handleSelectCard}
                      disabled={generatingPix || redirectingCard}
                      className="w-full p-4 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-indigo-500/60 dark:hover:border-indigo-500/60 bg-slate-50/50 dark:bg-slate-900/50 hover:bg-indigo-50/30 dark:hover:bg-indigo-950/20 transition-all text-left flex items-start justify-between gap-3 group disabled:opacity-60"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-indigo-600/30">
                          {redirectingCard ? <Loader2 className="w-5 h-5 animate-spin" /> : <CreditCard className="w-5 h-5" />}
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                              Cartão de Crédito
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                              Até 12x
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            Pague com segurança no checkout oficial do Mercado Pago com cartão de crédito parcelado.
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 shrink-0 mt-3 group-hover:translate-x-1 transition-transform" />
                    </button>
                  </div>

                  <div className="pt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                    <span>Pagamento seguro processado via Mercado Pago</span>
                  </div>
                </div>
              )}

              {/* PASSO 2: CHECKOUT INTERNO DO PIX */}
              {checkoutStep === "pix" && pixData && (
                <div className="space-y-5 text-center">
                  <div className="space-y-1">
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      Total a Pagar
                    </span>
                    <h3 className="text-3xl font-black text-slate-900 dark:text-white">
                      R$ {pixData.price.toFixed(2).replace(".", ",")}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Plano {pixData.planName} ({billingCycle === "year" ? "Anual" : "Mensal"})
                    </p>
                  </div>

                  {/* QR Code Pix */}
                  <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-inner inline-block mx-auto">
                    {pixData.qrCodeBase64 ? (
                      <img
                        src={
                          pixData.qrCodeBase64.startsWith("data:")
                            ? pixData.qrCodeBase64
                            : `data:image/png;base64,${pixData.qrCodeBase64}`
                        }
                        alt="QR Code Pix"
                        className="w-48 h-48 sm:w-52 sm:h-52 object-contain mx-auto"
                      />
                    ) : (
                      <QRCodeRenderer value={pixData.qrCodeText} size={200} />
                    )}
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xs mx-auto">
                    Abra o aplicativo do seu banco, escolha <strong>Pagar via Pix</strong> e aponte a câmera para o QR Code acima.
                  </p>

                  {/* Pix Copia e Cola */}
                  <div className="space-y-2 text-left">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Ou pague pelo Pix Copia-e-Cola:
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={pixData.qrCodeText}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 font-mono text-[11px] text-slate-600 dark:text-slate-300 outline-none select-all"
                      />
                      <button
                        type="button"
                        onClick={handleCopyPix}
                        className={`px-4 py-2 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1.5 transition-all shadow-sm ${
                          copiedPix
                            ? "bg-emerald-600 text-white"
                            : "bg-indigo-600 hover:bg-indigo-500 text-white"
                        }`}
                      >
                        {copiedPix ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedPix ? "Copiado!" : "Copiar"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Status de Confirmação em Tempo Real */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                      </span>
                      <span className="font-medium">
                        Aguardando confirmação do pagamento pelo banco...
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleCheckPixManual}
                      disabled={checkingPix}
                      className="w-full py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 transition-all disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${checkingPix ? "animate-spin text-indigo-500" : ""}`} />
                      <span>{checkingPix ? "Consultando banco..." : "Já realizei o pagamento / Verificar agora"}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* PASSO 3: SUCESSO E LIBERAÇÃO DO PLANO */}
              {checkoutStep === "success" && (
                <div className="py-6 text-center space-y-4 animate-in zoom-in-95">
                  <div className="w-16 h-16 rounded-full bg-emerald-500/10 text-emerald-500 border-2 border-emerald-500/30 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/20">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>

                  <div className="space-y-1">
                    <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
                      Pagamento Aprovado com Sucesso! 🎉
                    </h3>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto">
                      Sua assinatura do <strong>Plano {selectedPlanForCheckout}</strong> foi ativada. Todas as ferramentas e cotas já estão disponíveis para uso imediato.
                    </p>
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleCloseCheckoutModal}
                      className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg shadow-emerald-600/30 transition-all hover:scale-[1.02]"
                    >
                      Começar a Usar Agora
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function SettingsPage() {
  return (
    <React.Suspense fallback={<div className="p-8 text-center text-slate-400">Carregando configurações...</div>}>
      <SettingsContent />
    </React.Suspense>
  );
}
