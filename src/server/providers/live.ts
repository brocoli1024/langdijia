/** Implement using the provider's merchant SDK and verified webhook specification. */
export interface LiveCheckoutProvider<Name extends string> {
  name: Name;
  createCheckout(input: {
    orderId: string;
    amountTwd: number;
    returnUrl: string;
  }): Promise<{ providerRef: string; redirectUrl: string }>;
  confirmWebhook(
    raw: Uint8Array,
    headers: Headers,
  ): Promise<{ orderId: string; amountTwd: number; paid: boolean }>;
}
