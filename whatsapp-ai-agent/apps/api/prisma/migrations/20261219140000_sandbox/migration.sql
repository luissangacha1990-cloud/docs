-- Simulador de conversación del panel: contactos y conversaciones de prueba, sin número de WhatsApp.
ALTER TABLE "Contact" ADD COLUMN "isSandbox" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Conversation" ADD COLUMN "isSandbox" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Conversation" ALTER COLUMN "whatsappAccountId" DROP NOT NULL;
