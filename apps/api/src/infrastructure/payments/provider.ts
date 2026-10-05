export type CheckoutTerms = { id:string; email:string; amount:number; currency:'BRL'; billingCycle:'MONTHLY'|'ANNUAL' };
export type ProviderSubscription = { id:string; reference:string; status:'pending'|'authorized'|'paused'|'cancelled'; updatedAt:string; amount:number; currency:'BRL'; billingCycle:'MONTHLY'|'ANNUAL'; customerId:string|null };
export type ProviderPayment = { id:string; reference:string; status:'APPROVED'|'REJECTED'|'REVERSED'; amount:number; currency:'BRL'; periodStart:string; updatedAt:string };
export type Notification = { topic:'subscription'|'invoice'|'payment'; resourceId:string; eventId:string; payloadHash:string };
export type WebhookInput = {signature:string|undefined;requestId:string|undefined;resourceId:string;topic:string;body:unknown};
export interface PaymentProvider {
  recoverCheckout(reference:string,subscriptionId:string|null,payerEmail:string):Promise<{subscription:ProviderSubscription;url:string|null}|null>;
  handleWebhook(input:WebhookInput):Notification;
  createCustomer(email:string):Promise<{id:string}>;
  createCheckout(terms:CheckoutTerms):Promise<{id:string;url:string}>;
  getSubscription(id:string):Promise<ProviderSubscription>;
  cancelSubscription(id:string):Promise<void>;
  getPayment(id:string):Promise<ProviderPayment>;
  getInvoice(id:string):Promise<{subscriptionId:string;paymentId:string|null}>;
  changePlan(id:string,terms:{amount:number;currency:'BRL';billingCycle:'MONTHLY'|'ANNUAL';effectiveAt:string}):Promise<void>;
}
