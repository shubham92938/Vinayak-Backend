/**
 * Shree Vinayak Agency — real business data, transcribed from the firm's
 * exports dated 03-12-2026 (Product, PriceList, Inventory, Sale, Purchases,
 * Expenses and Balance reports).
 *
 * Amounts are in RUPEES here; the importer converts them to integer paise.
 * The source system gave every product the code "PC100", so the importer
 * assigns unique codes (SVA-P001 … SVA-P090) in the export order.
 *
 * Sales and purchases are header-level only (the exports carry no line
 * items). They are imported as historical bills with totals/paid/due and do
 * not move stock — current stock comes from the Inventory report.
 */

export const REAL_FIRM = {
  _id: 'shree-vinayak-agency',
  code: 'SVA',
  name: 'Shree Vinayak Agency',
  legalName: 'Shree Vinayak Agency',
  entity: 'Proprietorship',
  businessType: 'Irrigation Equipment & Agricultural Inputs',
  address: 'Shop No. 136, Agar Road',
  city: 'Ujjain',
  state: 'Madhya Pradesh',
  pincode: '456001',
  gstin: '',
  phone: '8989938999',
  email: '',
} as const;

/** Export date of the source reports; used as the opening-stock date. */
export const REAL_DATA_AS_OF = '2026-12-03';

/** Category display name → category code. */
export const REAL_CATEGORIES: [string, string][] = [
  ['DRIP', 'DRIP'],
  ['MINI', 'MINI'],
  ['MINI SPRINKLER', 'MINI-SPR'],
  ['PVC PIPE & FITTING', 'PVC'],
  ['POTATO SEED', 'SEED'],
  ['SPRAY PIPE', 'SPRAY'],
];

/**
 * name | category | available stock | unit | buying price | selling price
 * Selling price equals the PriceList export for every product.
 */
const PRODUCT_ROWS = `
AUTOMATE-TAFLONE TAP|DRIP|16|Nos|12|15
AUTOMATE -40MM RAIN PIPE HEAVY|DRIP|8|Nos|640|700
AUTOMATE-40 MM RAIN PIPE JOINER|DRIP|10|Nos|18|20
A- ONE WAY JAIN TYPE|MINI|30|Nos|230|250
AUTOMATE -32X40 MM RAIN PIPE COCK|DRIP|50|Nos|20|25
J- 75*25 MM FOOT BATAN TWO WAY|MINI|46|Nos|650|700
A- TWO WAY ADOPTORE JAIN TYPE|MINI|26|Nos|250|300
J - 3/4" RISER PIPE|MINI|14|Nos|150|200
AUTOMATE-75*3/4" PORTEBAL FOOT BUTTUN|MINI|4|Nos|240|250
A-COUPLER KP TO TAIL JAIN|MINI|2|Nos|150|200
A-COUPLER C TO TAIL JAIN|MINI|2|Nos|200|250
J-75MM UNI METARLOG TO SM+ CUPLER|MINI|2|Nos|200|250
J- 1" AIR RELEASE VALVE|DRIP|2|Nos|120|150
J-75MM UNION VALVE PVC|DRIP|1|Nos|650|750
J-75MM TEE DAMROO SENTAR MALE|MINI|2|Nos|420|450
J-75MM PCN F/F|MINI|2|Nos|280|300
J-90*75MM REDUCER HDPE|MINI|1|Nos|370|450
J-32MM JOINER|MINI|50|Nos|50|60
J-32MM END CAP|MINI|140|Nos|25|30
J-32 MM HEX NIPPLE PVC|MINI|140|Nos|18|20
J- 75 MM HDPE PIPE 4.5 MTR (15 FEET)|MINI SPRINKLER|310|Nos|630|690
75 MM FTA PN 10|PVC PIPE & FITTING|2|Nos|60|80
J-2.5" SCREEN FILLTER|MINI|5|Nos|2350|2500
16mm cock|DRIP|0|Nos|5|7
PRESSURE GAUGE|MINI|1|Nos|200|250
gromate|DRIP|125|Nos|2.5|4
75MM TEE PN 6|PVC PIPE & FITTING|30|Nos|50|60
50MM TEE PN 10|PVC PIPE & FITTING|30|Nos|40|50
75 MM ELBOW PN 4|PVC PIPE & FITTING|15|Nos|35|40
110MM PVC TH ELBOW PN 10|PVC PIPE & FITTING|6|Nos|326|375
J-8MM VINAYL TUBE|MINI|1303|Nos|50|60
J - RISER ROAD MINI|MINI|1302|Nos|60|70
J - MINI SPRINKLER NOZAL 5022 - SDU|MINI|1304|Nos|90|100
J-75MM HDPE PIPE 3 MTR|MINI|78|Nos|350|400
J- PORTEBLE NOZAL PVC 5035|MINI|18|Nos|200|250
40 MM PVC ELBOW|PVC PIPE & FITTING|10|Nos|25|30
110 MM SOKET PVC 4 KG|PVC PIPE & FITTING|3|Nos|55|65
75 MM PVC SOKET 4 KG|PVC PIPE & FITTING|10|Nos|20|30
90MM FTA PN 10|PVC PIPE & FITTING|10|Nos|80|100
90 MM MTA PN 10|PVC PIPE & FITTING|20|Nos|80|100
110X90MM REDUCER PN 10|PVC PIPE & FITTING|4|Nos|110|130
90X75MM REDUCER PN 10|PVC PIPE & FITTING|10|Nos|80|90
75X63 MM REDUCER PN 10|PVC PIPE & FITTING|12|Nos|50|60
J-PORTEBAL NOZZLE METAL JI3|MINI|4|Nos|750|850
J-40 MM UNION VALVE|DRIP|2|Nos|200|220
J- 63MM UNION VALVE PVC|PVC PIPE & FITTING|5|Nos|380|400
J- TAFLON TAP|MINI|50|Nos|35|40
90MM ELBOW PN 4|PVC PIPE & FITTING|15|Nos|50|60
75 MM REPAIR COUPLER PVC|PVC PIPE & FITTING|8|Nos|150|160
63 MM MTA PN 10|PVC PIPE & FITTING|20|Nos|40|50
63 MM FTA PN 10|PVC PIPE & FITTING|20|Nos|50|60
90 MM END CAP PN 10|PVC PIPE & FITTING|15|Nos|70|80
63 MM END CAP PN 10|PVC PIPE & FITTING|20|Nos|20|25
75 MM TH ELBOW PN 6|PVC PIPE & FITTING|35|Nos|60|80
90MM REPAIR COUPLER PVC|PVC PIPE & FITTING|11|Nos|240|250
110MM REPAIR COUPLER PVC|PVC PIPE & FITTING|4|Nos|330|350
50 MM ELBOW PN 10|PVC PIPE & FITTING|30|Nos|40|50
50 MM TEE PN 10|PVC PIPE & FITTING|0|Nos|40|45
75MM TEE PN 10|PVC PIPE & FITTING|0|Nos|130|150
J-75X25MM FOOT BUTUN SM +|MINI|86|Nos|480|500
J-PVC RISER ROAD MINI|MINI|10|Nos|100|120
AIR ALOO LAUKAR SEED SIZE|POTATO SEED|0|Nos|1750|1850
40 MM DRILER BIT|DRIP|4|Nos|70|80
AUTOMATE -16 MM COCK|DRIP|79|Nos|7|8
J-16 MM END STOPER|DRIP|0|Nos|2|3
J- DRIPER 8 LPH|DRIP|400|Nos|4|5
AUTOMATE-16 MM PEPCI COCK YELLOW|DRIP|36|Nos|7|8
J-16 MM JOINER TURBO|DRIP|115|Nos|4|5
J 3" SCREEN FILLTER JAIN|MINI|8|Nos|2900|3250
J- 16 MM DRIP LATERAL CLASS 2 400 MTR|DRIP|0|m|15|16
AIR ALOO LADEY ROSETA (LR) SEED SIZE|POTATO SEED|0|Nos|1700|1700
63 MM FLUSH VALVE|DRIP|20|Nos|100|120
110X90 MM RED TEE PN 10|PVC PIPE & FITTING|6|Nos|310|330
90MM TH END CAP PN 10|PVC PIPE & FITTING|85|Nos|60|70
J-75 MM HDPE PIPE 6 MTR|MINI|131|Nos|720|790
J- 32MM BALL VALVE|MINI|240|Nos|150|170
J- 75*32MM SERVICE SEDAL|MINI|60|Nos|100|120
J-32MM PLAIN TUBE CLASS 2|MINI|16200|Nos|39|40
J 427 MINI PART CIRCAL NOZAL|MINI|375|Nos|200|250
90MM TH TEE PN 10|PVC PIPE & FITTING|18|Nos|230|260
75MM TH TEE PN 10|PVC PIPE & FITTING|28|Nos|160|190
SOLVENT 1000ML PVC|PVC PIPE & FITTING|10|Nos|630|650
J- 75 MM HDPE TEE SM+|MINI|10|Nos|370|400
J-75MM HDPE ELBOW SM+|MINI|10|Nos|300|350
J-75MM HDPE MALE TO MALE COUPLER SM+|MINI|25|Nos|180|200
J-75MM HDPE END CAP SM+|MINI|51|Nos|80|100
J-75MM HDPE FEMALE PCN SM+|MINI|22|Nos|230|250
J-8MM SPRAY PIPE 14 KG 300 MTR|SPRAY PIPE|0|Nos|8690|8800
J-11MM SPRAY PIPE 14 KG 300 MTR|SPRAY PIPE|0|Nos|10980|11150
J-75MM HDPE FEMALE TO FEMALE UNI COUPLER|MINI|15|Nos|250|300
`;

export interface RealProductRow {
  name: string;
  category: string;
  quantity: number;
  unit: string;
  buyingPrice: number;
  sellingPrice: number;
}

export const REAL_PRODUCTS: RealProductRow[] = PRODUCT_ROWS.trim()
  .split('\n')
  .map((line) => {
    const [name, category, quantity, unit, buy, sell] = line.split('|');
    return {
      name: name.trim(),
      category: category.trim(),
      quantity: Number(quantity),
      unit: unit.trim(),
      buyingPrice: Number(buy),
      sellingPrice: Number(sell),
    };
  });

/** Customer name as it should be stored → aliases used in the Sale export. */
export const REAL_CUSTOMERS: { name: string; customerType: string; notes?: string }[] = [
  { name: 'SHREE SIDDHIVINAYAK PIPE AGENCY', customerType: 'Wholesale' },
  { name: 'VIKEY BHIYA KHEDAKHAJURIYA', customerType: 'Retail' },
  { name: 'Kannu Agritech', customerType: 'Wholesale' },
  { name: 'CUSTOMER', customerType: 'Retail', notes: 'Walk-in / counter customer' },
  { name: 'SHER SINGH', customerType: 'Retail' },
  { name: 'jitendra jatt', customerType: 'Retail' },
  { name: 'hakam singh', customerType: 'Retail' },
  { name: 'rahul', customerType: 'Retail' },
  { name: 'Gupta Electrical', customerType: 'Wholesale' },
  { name: 'Prem Engineering', customerType: 'Wholesale' },
  { name: 'shiv shakti irrigation', customerType: 'Wholesale' },
  { name: 'National Machinery', customerType: 'Wholesale' },
];

export const REAL_VENDORS: string[] = ['SHREE SIDDHIVINAYAK PIPE AGENCY', 'sawariya'];

export interface RealSaleRow {
  number: string; // source order number (unique)
  documentNumber: string; // invoice / challan number
  date: string; // YYYY-MM-DD
  customer: string;
  total: number;
  paid: number; // advance received at billing
  paymentMode: string;
}

/** Sale export ("Order" list). All rows were APPROVED in the source system. */
export const REAL_SALES: RealSaleRow[] = [
  { number: 'ORD-001919', documentNumber: 'CHL-20261004-019', date: '2026-10-04', customer: 'SHREE SIDDHIVINAYAK PIPE AGENCY', total: 7500, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001754', documentNumber: 'VA-016', date: '2026-08-20', customer: 'SHREE SIDDHIVINAYAK PIPE AGENCY', total: 28238, paid: 0, paymentMode: 'Credit' },
  { number: 'ORD-001752', documentNumber: '19', date: '2026-08-17', customer: 'SHREE SIDDHIVINAYAK PIPE AGENCY', total: 302490, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001751', documentNumber: 'VA-18', date: '2026-08-17', customer: 'SHREE SIDDHIVINAYAK PIPE AGENCY', total: 357015, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001735', documentNumber: 'VA-17', date: '2026-08-10', customer: 'VIKEY BHIYA KHEDAKHAJURIYA', total: 62110, paid: 50000, paymentMode: 'Online' },
  { number: 'ORD-001734', documentNumber: 'return', date: '2026-08-10', customer: 'SHREE SIDDHIVINAYAK PIPE AGENCY', total: 700, paid: 0, paymentMode: 'Credit' },
  { number: 'ORD-001733', documentNumber: '16', date: '2026-08-09', customer: 'Kannu Agritech', total: 20300, paid: 0, paymentMode: 'Cash' },
  { number: 'ORD-001731', documentNumber: '15', date: '2026-08-09', customer: 'CUSTOMER', total: 10400, paid: 10400, paymentMode: 'Cash' },
  { number: 'ORD-001681', documentNumber: 'VA-014-26/27', date: '2026-07-15', customer: 'SHER SINGH', total: 8400, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001680', documentNumber: '13', date: '2026-07-15', customer: 'jitendra jatt', total: 10400, paid: 0, paymentMode: 'Credit' },
  { number: 'ORD-001678', documentNumber: 'VA-012-26/27', date: '2026-07-15', customer: 'hakam singh', total: 8400, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001677', documentNumber: 'VA-011-26/27', date: '2026-07-15', customer: 'rahul', total: 10400, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001676', documentNumber: 'VA-010-26/27', date: '2026-07-15', customer: 'Gupta Electrical', total: 81000, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001675', documentNumber: 'VA-009-26/27', date: '2026-07-15', customer: 'Prem Engineering', total: 73350, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001670', documentNumber: 'VA-008-26/27', date: '2026-07-11', customer: 'Kannu Agritech', total: 10150, paid: 0, paymentMode: 'Credit' },
  { number: 'ORD-001663', documentNumber: '09', date: '2026-07-09', customer: 'shiv shakti irrigation', total: 8200, paid: 0, paymentMode: 'Credit' },
  { number: 'ORD-001649', documentNumber: '07', date: '2026-07-08', customer: 'Kannu Agritech', total: 24150, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001648', documentNumber: '06', date: '2026-07-08', customer: 'National Machinery', total: 202000, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001647', documentNumber: '2', date: '2026-07-08', customer: 'Prem Engineering', total: 49150, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001646', documentNumber: '05', date: '2026-07-08', customer: 'Gupta Electrical', total: 48600, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001645', documentNumber: '04', date: '2026-07-08', customer: 'Prem Engineering', total: 51250, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001644', documentNumber: '03', date: '2026-07-08', customer: 'Kannu Agritech', total: 16100, paid: 0, paymentMode: 'Online' },
  { number: 'ORD-001640', documentNumber: '01', date: '2026-07-07', customer: 'National Machinery', total: 81000, paid: 0, paymentMode: 'Online' },
];

export interface RealPurchaseRow {
  number: string;
  vendorInvoiceNumber: string;
  vendor: string;
  date: string;
  total: number;
  paid: number;
  paymentMode: string;
  sourceStatus: string;
}

/** Purchases export. Every bill is fully unpaid in the source system. */
export const REAL_PURCHASES: RealPurchaseRow[] = [
  { number: 'PRS-000683', vendorInvoiceNumber: 'SVB - 910', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-10-15', total: 90560, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000682', vendorInvoiceNumber: 'SVB - 909', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-10-15', total: 264532, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000677', vendorInvoiceNumber: 'SVB -198', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-10-15', total: 15020, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000666', vendorInvoiceNumber: 'SVB -194 0', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-10-14', total: 6250, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000664', vendorInvoiceNumber: 'SVB - 194', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-10-14', total: 181520, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000629', vendorInvoiceNumber: 'SV-854', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-10-05', total: 1400, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000628', vendorInvoiceNumber: 'SV-851', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-10-05', total: 6750, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000589', vendorInvoiceNumber: '', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-09-27', total: 855620, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000553', vendorInvoiceNumber: '', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-08-23', total: 2120, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000550', vendorInvoiceNumber: 'SELF P', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-08-20', total: 670, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000543', vendorInvoiceNumber: '1', vendor: 'sawariya', date: '2026-08-10', total: 1045, paid: 0, paymentMode: 'Credit', sourceStatus: 'Approved' },
  { number: 'PRS-000541', vendorInvoiceNumber: 'SVB 865', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-08-09', total: 700, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000528', vendorInvoiceNumber: 'SVB-553,54,55,56', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-07-25', total: 519360, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000515', vendorInvoiceNumber: 'T-030', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-07-23', total: 1850, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000514', vendorInvoiceNumber: 'T-029', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-07-23', total: 34824, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000500', vendorInvoiceNumber: 'SVB-853 854', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-07-07', total: 193728, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000492', vendorInvoiceNumber: 'SVB-850', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-07-04', total: 54210, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000491', vendorInvoiceNumber: 'SVB-851', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-07-04', total: 357786, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000490', vendorInvoiceNumber: 'T-SV-020', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-07-01', total: 108420, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
  { number: 'PRS-000486', vendorInvoiceNumber: 'SVB-155', vendor: 'SHREE SIDDHIVINAYAK PIPE AGENCY', date: '2026-06-22', total: 388700, paid: 0, paymentMode: 'Online', sourceStatus: 'Completed' },
];

export interface RealExpenseRow {
  date: string;
  type: string;
  category: string;
  amount: number;
  mode: 'Cash';
  description: string;
}

export const REAL_EXPENSES: RealExpenseRow[] = [
  { date: '2026-04-08', type: 'Other', category: 'MINI', amount: 51000, mode: 'Cash', description: 'SHOP ADVANCE' },
  { date: '2026-06-01', type: 'Other', category: 'MINI', amount: 13500, mode: 'Cash', description: 'SHOP RENT FOR 21 DAYS' },
  { date: '2026-06-01', type: 'Other', category: 'MINI', amount: 3890, mode: 'Cash', description: 'AGREEMENT, LOCK, PAINT, CLEANING, LABOUR, SURVEY LIMBAPIPLYA, TEA' },
  { date: '2026-08-09', type: 'Other', category: 'MINI', amount: 3000, mode: 'Cash', description: 'Badi gadi aayi thi first time, uska bhaada' },
];

/**
 * Firm Balance report (03-12-2026). Cash and Online become the current
 * balances of the two money accounts (opening balance is back-calculated so
 * opening + transactions = current).
 *
 * "Credit" (₹13,30,893) is informational only: the Sale export's dues add up
 * to ₹14,10,903, a ₹80,010 gap that is not explained by any exported record
 * (most likely customer receipts that were not part of the exports). We do not
 * invent a payment to hide it — record the real receipts via Payment In.
 */
export const REAL_BALANCES = {
  cash: 18820,
  online: 74655,
  credit: 1330893,
  subsidy: 0,
} as const;
