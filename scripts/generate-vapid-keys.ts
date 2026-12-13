/**
 * Gerador de Chaves VAPID para QR MASTER
 * 
 * Uso: npx tsx scripts/generate-vapid-keys.ts
 */

import { generateVapidKeys } from "../src/lib/doorbell/vapid";

const keys = generateVapidKeys();

console.log("==================================================");
console.log("🔑 CHAVES VAPID GERADAS COM SUCESSO (NIST P-256)");
console.log("==================================================\n");
console.log("Adicione as seguintes linhas ao seu arquivo .env:\n");
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY="${keys.publicKey}"`);
console.log(`VAPID_PRIVATE_KEY="${keys.privateKey}"`);
console.log(`VAPID_SUBJECT="mailto:suporte@qrmasterdigital.com"\n`);
console.log("==================================================");
