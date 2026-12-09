import { handlePaymentWebhookPost } from "@/lib/integrations/payment/webhook-handler";

export async function POST(request: Request) {
  return handlePaymentWebhookPost(request);
}
