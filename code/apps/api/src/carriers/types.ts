import type { OrderDocument } from "../documents/types.ts";
import type { ExecutionIncident } from "../execution-control/types.ts";
import type { FinancePayment } from "../finance/types.ts";
import type { LoadOrder, PartnerOrganization } from "../loads/types.ts";
import type {
  CarrierBlockReason,
  CarrierCorrectionRule,
  CarrierQualityScoreSnapshot,
  Counterparty,
  CounterpartyChangeEvent
} from "../master-data/types.ts";
import type { Order } from "../tms/types.ts";

export type CarrierProfile = {
  counterparty: Counterparty;
  history: CounterpartyChangeEvent[];
  blockReasons: CarrierBlockReason[];
  correctionRules: CarrierCorrectionRule[];
  partnerOrganizations: PartnerOrganization[];
  loadOrders: LoadOrder[];
  orders: Order[];
  documents: OrderDocument[];
  payments: FinancePayment[];
  incidents: ExecutionIncident[];
  quality: CarrierQualityScoreSnapshot;
};

