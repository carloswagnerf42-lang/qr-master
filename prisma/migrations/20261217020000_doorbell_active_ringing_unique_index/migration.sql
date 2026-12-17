-- Índice parcial único anti-trote: garante em nível de banco no máximo uma chamada ativa em RINGING por campainha
CREATE UNIQUE INDEX IF NOT EXISTS "DoorbellCall_active_ringing_doorbell_key"
ON "public"."DoorbellCall"("doorbellId")
WHERE "status" = 'RINGING';
