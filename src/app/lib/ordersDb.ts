import { getSupabase, isSupabaseConfigured } from './supabaseClient';
import { requestMessage } from './requestErrors';
import type {
  OrderPriceOption,
  UserOrder,
  UserOrderKind,
  UserOrderStatus,
} from '../data/userOrders';
import type { OrderQuantityPlan } from '../data/orderQuantities';
import type { OrderDeliveryInfo } from '../data/orderDelivery';

export type ManufacturerQuoteTierRow = {
  shipping?: import('./freight').ShippingTerms;
  unitPriceCents?: number;
  currency?: import('./currency').Currency;
  shippingCurrency?: import('./currency').Currency;
  id: string;
  kind: 'sample' | 'bulk';
  label: string;
  totalUnits: number;
  manufacturerQuoteCents: number;
  leadTimeDays?: number;
  deliveryOptionId?: string;
  shippingQuoteCents?: number;
};

export type OrderRow = {
  paid_currency?: import('./currency').Currency|null;
  total_currency?: import('./currency').Currency|null;
  routing_version?: number;
  quote_expires_at?: string|null;
  production_released_at?: string|null;
  payment_verified_at?: string|null;
  fully_dispatched_at?: string | null;
  completion_due_at?: string | null;
  completion_on_hold?: boolean | null;
  completion_hold_reason?: string | null;
  delivery_confirmed_at?: string | null;
  delivery_confirmed_by?: string | null;
  delivery_confirmation_note?: string | null;
  completed_at?: string | null;
  completion_method?: 'admin_delivery' | 'automatic' | null;
  manufacturer_submitted_at?: string|null;
  qc_status?: import('../data/qualityControl').QcReportStatus;
  id: string;
  user_id: string;
  kind: UserOrderKind;
  product_name: string;
  garment_type: string;
  product_id: string | null;
  status: UserOrderStatus;
  status_label: string;
  total: number | null;
  tracking: string | null;
  order_quantities: OrderQuantityPlan | null;
  price_options: OrderPriceOption[] | null;
  selected_price_option_id: string | null;
  paid_amount_cents: number | null;
  export_format: 'pdf' | 'pdf_bundle' | null;
  revision_used: boolean;
  download_ready: boolean;
  priced_at: string | null;
  quote_request: UserOrder['quoteRequest'] | null;
  specifications: UserOrder['specifications'] | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  delivery_address: OrderDeliveryInfo | null;
  assigned_manufacturer_id: string | null;
  assigned_at: string | null;
  due_quote_by: string | null;
  manufacturer_quote: ManufacturerQuoteTierRow[] | null;
  factory_status: UserOrder['factoryStatus'] | null;
  factory_reject_reason: string | null;
  quoted_at: string | null;
  ops_notes: string | null;
  created_at: string;
  updated_at: string;
};

function requireConfigured(): void {
  if (!isSupabaseConfigured) {
    throw new Error('Database is not configured. Add Supabase keys to .env');
  }
}

function formatOrderDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function rowToUserOrder(row: OrderRow): UserOrder {
  return {
    id: row.id,
    paidCurrency: row.paid_currency??undefined,
    totalCurrency: row.total_currency??undefined,
    routingVersion: row.routing_version,
    quoteExpiresAt: row.quote_expires_at ?? undefined,
    productionReleasedAt: row.production_released_at ?? undefined,
    paymentVerifiedAt: row.payment_verified_at ?? undefined,
    fullyDispatchedAt: row.fully_dispatched_at ?? undefined,
    completionDueAt: row.completion_due_at ?? undefined,
    completionOnHold: row.completion_on_hold ?? undefined,
    completionHoldReason: row.completion_hold_reason ?? undefined,
    deliveryConfirmedAt: row.delivery_confirmed_at ?? undefined,
    deliveryConfirmedBy: row.delivery_confirmed_by ?? undefined,
    deliveryConfirmationNote: row.delivery_confirmation_note ?? undefined,
    completedAt: row.completed_at ?? undefined,
    completionMethod: row.completion_method ?? undefined,
    manufacturerSubmittedAt: row.manufacturer_submitted_at ?? undefined,
    qcStatus: row.qc_status,
    kind: row.kind,
    productName: row.product_name,
    garmentType: row.garment_type,
    productId: row.product_id ?? undefined,
    status: row.status,
    statusLabel: row.status_label,
    orderDate: formatOrderDate(row.created_at),
    total: row.total == null ? null : Number(row.total),
    tracking: row.tracking,
    orderQuantities: row.order_quantities ?? undefined,
    priceOptions: row.price_options ?? undefined,
    selectedPriceOptionId: row.selected_price_option_id ?? undefined,
    paidAmountCents: row.paid_amount_cents ?? undefined,
    exportFormat: row.export_format ?? undefined,
    revisionUsed: row.revision_used,
    downloadReady: row.download_ready,
    pricedAt: row.priced_at ?? undefined,
    quoteRequest: row.quote_request ?? undefined,
    notes: row.quote_request?.notes ?? undefined,
    specifications: row.specifications ?? undefined,
    contactName: row.contact_name ?? undefined,
    contactEmail: row.contact_email ?? undefined,
    contactPhone: row.contact_phone ?? undefined,
    delivery: row.delivery_address ?? undefined,
    assignedManufacturerId: row.assigned_manufacturer_id ?? undefined,
    assignedAt: row.assigned_at ?? undefined,
    dueQuoteBy: row.due_quote_by ?? undefined,
    manufacturerQuote: row.manufacturer_quote ?? undefined,
    factoryStatus: row.factory_status ?? undefined,
    factoryRejectReason: row.factory_reject_reason ?? undefined,
    quotedAt: row.quoted_at ?? undefined,
    opsNotes: row.ops_notes ?? undefined,
  };
}

export type CreateOrderDbInput = {
  id?: string;
  sourceOrderId?: string;
  useApprovedSample?: boolean;
  kind: UserOrderKind;
  productName: string;
  garmentType: string;
  productId?: string;
  status: UserOrderStatus;
  statusLabel: string;
  total?: number | null;
  orderQuantities?: OrderQuantityPlan;
  priceOptions?: OrderPriceOption[];
  exportFormat?: 'pdf' | 'pdf_bundle';
  pricedAt?: string;
  quoteRequest?: UserOrder['quoteRequest'];
  specifications?: UserOrder['specifications'];
  downloadReady?: boolean;
  revisionUsed?: boolean;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  delivery?: OrderDeliveryInfo;
};

export type OrderPatch = Partial<{
  status: UserOrderStatus;
  statusLabel: string;
  total: number | null;
  tracking: string | null;
  orderQuantities: OrderQuantityPlan | null;
  priceOptions: OrderPriceOption[] | null;
  selectedPriceOptionId: string | null;
  paidAmountCents: number | null;
  exportFormat: 'pdf' | 'pdf_bundle' | null;
  revisionUsed: boolean;
  downloadReady: boolean;
  pricedAt: string | null;
  quoteRequest: UserOrder['quoteRequest'] | null;
  specifications: UserOrder['specifications'] | null;
  assignedManufacturerId: string | null;
  assignedAt: string | null;
  dueQuoteBy: string | null;
  manufacturerQuote: ManufacturerQuoteTierRow[] | null;
  factoryStatus: UserOrder['factoryStatus'] | null;
  factoryRejectReason: string | null;
  quotedAt: string | null;
  opsNotes: string | null;
}>;

export async function listOrders(): Promise<UserOrder[]> {
  requireConfigured();
  const supabase = getSupabase();
  const {data:{session},error:sessionError}=await supabase.auth.getSession();if(sessionError)throw sessionError;if(!session)return [];

  const { data, error } = await supabase
    .from('account_orders')
    .select('*').eq('user_id',session.user.id)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as OrderRow[]).map(rowToUserOrder);
}

export async function getOrder(id: string): Promise<UserOrder | null> {
  requireConfigured();
  const supabase = getSupabase();
  const { data, error } = await supabase.from('account_orders').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return rowToUserOrder(data as OrderRow);
}

export async function insertOrder(input: CreateOrderDbInput): Promise<UserOrder> {
  requireConfigured();
  const supabase = getSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw new Error(requestMessage(userError, 'Could not verify your account. Please sign in again.'));
  if (!user) throw new Error('You must be signed in to create an order');

  const payload = {
    ...(input.id ? { id: input.id } : {}),
    user_id: user.id,
    kind: input.kind,
    product_name: input.productName,
    garment_type: input.garmentType,
    product_id: input.productId ?? null,
    status: input.status,
    status_label: input.statusLabel,
    total: input.total ?? null,
    order_quantities: input.orderQuantities ?? null,
    price_options: input.priceOptions ?? null,
    export_format: input.exportFormat ?? null,
    priced_at: input.pricedAt ?? null,
    quote_request: input.quoteRequest ?? null,
    specifications: input.specifications ?? null,
    download_ready: input.downloadReady ?? false,
    revision_used: input.revisionUsed ?? false,
    contact_name: input.contactName ?? null,
    contact_email: input.contactEmail ?? null,
    contact_phone: input.contactPhone ?? null,
    delivery_address: input.delivery ?? null,
  };

  const { data, error } = input.sourceOrderId
    ? await supabase.rpc('customer_create_linked_order', { p_input: payload, p_source: input.sourceOrderId, p_use_approved_sample: Boolean(input.useApprovedSample) })
    : await supabase.rpc('create_customer_order', { p_input: payload });
  if (error) throw new Error(requestMessage(error, 'Could not create order. Please try again.'));
  return rowToUserOrder(data as OrderRow);
}

export async function patchOrder(id: string, patch: OrderPatch): Promise<UserOrder> {
  requireConfigured();
  const supabase = getSupabase();

  const payload: Record<string, unknown> = {};
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.statusLabel !== undefined) payload.status_label = patch.statusLabel;
  if (patch.total !== undefined) payload.total = patch.total;
  if (patch.tracking !== undefined) payload.tracking = patch.tracking;
  if (patch.orderQuantities !== undefined) payload.order_quantities = patch.orderQuantities;
  if (patch.priceOptions !== undefined) payload.price_options = patch.priceOptions;
  if (patch.selectedPriceOptionId !== undefined) {
    payload.selected_price_option_id = patch.selectedPriceOptionId;
  }
  if (patch.paidAmountCents !== undefined) payload.paid_amount_cents = patch.paidAmountCents;
  if (patch.exportFormat !== undefined) payload.export_format = patch.exportFormat;
  if (patch.revisionUsed !== undefined) payload.revision_used = patch.revisionUsed;
  if (patch.downloadReady !== undefined) payload.download_ready = patch.downloadReady;
  if (patch.pricedAt !== undefined) payload.priced_at = patch.pricedAt;
  if (patch.quoteRequest !== undefined) payload.quote_request = patch.quoteRequest;
  if (patch.specifications !== undefined) payload.specifications = patch.specifications;
  if (patch.assignedManufacturerId !== undefined) {
    payload.assigned_manufacturer_id = patch.assignedManufacturerId;
  }
  if (patch.assignedAt !== undefined) payload.assigned_at = patch.assignedAt;
  if (patch.dueQuoteBy !== undefined) payload.due_quote_by = patch.dueQuoteBy;
  if (patch.manufacturerQuote !== undefined) payload.manufacturer_quote = patch.manufacturerQuote;
  if (patch.factoryStatus !== undefined) payload.factory_status = patch.factoryStatus;
  if (patch.factoryRejectReason !== undefined) {
    payload.factory_reject_reason = patch.factoryRejectReason;
  }
  if (patch.quotedAt !== undefined) payload.quoted_at = patch.quotedAt;
  if (patch.opsNotes !== undefined) payload.ops_notes = patch.opsNotes;

  const {data,error}=await supabase.rpc('patch_account_order',{p_order_id:id,p_patch:payload});
  if (error) throw error;
  return rowToUserOrder(data as OrderRow);
}

/** Upload files under `{userId}/{orderId}/filename` in the order-uploads bucket. */
export async function uploadOrderFiles(
  orderId: string,
  files: File[],
): Promise<{ path: string; name: string }[]> {
  requireConfigured();
  if (files.length === 0) return [];
  const supabase = getSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error('You must be signed in to upload files');

  const uploaded: { path: string; name: string }[] = [];
  for (const file of files) {
    const safeName = file.name.replace(/[^\w.\-()+ ]+/g, '_');
    const path = `${user.id}/${orderId}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await supabase.storage.from('order-uploads').upload(path, file, {
      contentType: file.type || ({svg:'image/svg+xml',ai:'application/postscript',eps:'application/postscript',pdf:'application/pdf'}[file.name.split('.').pop()?.toLowerCase()??''] || 'application/octet-stream'),
      cacheControl: '3600',
      upsert: false,
    });
    if (error) throw new Error(requestMessage(error, 'Could not upload order files'));
    uploaded.push({ path, name: file.name });
  }
  return uploaded;
}

/** Copy saved reference uploads into the immutable submitted order's folder. */
export async function copyOrderFiles(orderId:string,files:{path:string;name:string}[]):Promise<{path:string;name:string}[]>{
  if(!files.length)return [];
  const client=getSupabase();const {data:{user},error}=await client.auth.getUser();
  if(error||!user)throw Error('You must be signed in to upload files');
  const copied:{path:string;name:string}[]=[];
  for(const file of files){
    if(file.path.split('/')[0]!==user.id||file.path.includes('..'))throw Error('Reference file access denied');
    const name=file.name.replace(/[^\w.\-()+ ]+/g,'_');const path=`${user.id}/${orderId}/${crypto.randomUUID()}-${name}`;
    const result=await client.storage.from('order-uploads').copy(file.path,path);
    if(result.error)throw Error(requestMessage(result.error,'Could not upload order files'));
    copied.push({path,name:file.name});
  }
  return copied;
}

/** Signed URLs for uploaded files (caller must be the owner or a superadmin). */
export async function createUploadSignedUrls(
  paths: string[],
  expiresIn = 3600,
): Promise<Record<string, string>> {
  requireConfigured();
  if (paths.length === 0) return {};
  const supabase = getSupabase();
  const result: Record<string, string> = {};
  for (const path of paths) {
    const { data, error } = await supabase.storage
      .from('order-uploads')
      .createSignedUrl(path, expiresIn);
    if (!error && data?.signedUrl) result[path] = data.signedUrl;
  }
  return result;
}
