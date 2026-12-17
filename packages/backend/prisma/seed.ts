// Development seed: multi-tenant bootstrap + demo data for the dashboards.
//
// Why this exists: `Company.tenantId` and `User.tenantId` are NOT NULL and every
// write path derives the tenant from the authenticated request, so an empty
// database cannot be bootstrapped through the API. This seed creates the minimum
// working set:
//   Tenant -> Company (firma) -> User -> UserCompany
// and then adds demo data adapted to the multi-firma schema so the Next.js
// dashboards (and especially the "Bandeja de Aprobacion de Partes Diarios")
// have something to render.
//
// Idempotent: demo tables are wiped in reverse-FK order and recreated with fixed
// ids; the tenant bootstrap uses upserts, so it is safe to run repeatedly.
// Run with: pnpm --filter backend db:seed
import 'dotenv/config';
import * as argon2 from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';
import { INPUT_CATEGORY_DEFAULTS } from './input-category-defaults';
import { buildFinanceDemoData } from './seed-finance-demo';

const TENANT_ID = '00000000-0000-4000-8000-000000000001';
const COMPANY_ID = '00000000-0000-4000-8000-000000000002';
const USER_ID = '00000000-0000-4000-8000-000000000003';
const USER_COMPANY_ID = '00000000-0000-4000-8000-000000000004';

const TENANT_NAME = process.env.SEED_TENANT_NAME ?? 'Grupo Eliggi';
const COMPANY_NAME = process.env.SEED_COMPANY_NAME ?? 'Eliggi';
const COMPANY_CUIT = process.env.SEED_COMPANY_CUIT ?? '30-00000000-1';
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@agrolify.local';
const ADMIN_USERNAME = process.env.SEED_ADMIN_USERNAME ?? 'admin';
const ADMIN_PASSWORD = requireSeedAdminPassword();
const INGENIERO_EMAIL = process.env.SEED_INGENIERO_EMAIL ?? 'ingeniero@agrolify.local';
const INGENIERO_USERNAME = process.env.SEED_INGENIERO_USERNAME ?? 'ingeniero';
const INGENIERO_PASSWORD = requireSeedIngenieroPassword();
const PRODUCTOR_EMAIL = process.env.SEED_PRODUCTOR_EMAIL ?? 'productor@agrolify.local';
const PRODUCTOR_USERNAME = process.env.SEED_PRODUCTOR_USERNAME ?? 'productor';
const PRODUCTOR_PASSWORD = process.env.SEED_PRODUCTOR_PASSWORD?.trim() || ADMIN_PASSWORD;
const SUPERVISOR_EMAIL = process.env.SEED_SUPERVISOR_EMAIL ?? 'supervisor@agrolify.local';
const SUPERVISOR_USERNAME = process.env.SEED_SUPERVISOR_USERNAME ?? 'supervisor';
const SUPERVISOR_PASSWORD = process.env.SEED_SUPERVISOR_PASSWORD?.trim() || ADMIN_PASSWORD;
const OPERARIO_EMAIL = process.env.SEED_OPERARIO_EMAIL ?? 'operario@agrolify.local';
const OPERARIO_USERNAME = process.env.SEED_OPERARIO_USERNAME ?? 'operario';
const OPERARIO_PASSWORD = process.env.SEED_OPERARIO_PASSWORD?.trim() || ADMIN_PASSWORD;

function requireSeedAdminPassword(): string {
  const value = process.env.SEED_ADMIN_PASSWORD;
  if (!value || value.trim().length === 0) {
    throw new Error(
      'SEED_ADMIN_PASSWORD is not set. Define it in the environment before running the seed.',
    );
  }
  return value;
}

function requireSeedIngenieroPassword(): string {
  const value = process.env.SEED_INGENIERO_PASSWORD;
  if (!value || value.trim().length === 0) {
    throw new Error(
      'SEED_INGENIERO_PASSWORD is not set. Define it in the environment before running the seed.',
    );
  }
  return value;
}

// Deterministic ids for demo rows: 00000000-0000-4000-8000-000000000NNN.
// The bootstrap ids occupy 1..4, so demo rows start at 100 to avoid collisions.
const did = (n: number): string =>
  `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;

// Lot polygon in the repo's short coords format `[[lat, lon], …]`, the shape
// the weather integration resolves (`centroidOfCoords`). Built as a ~1 km
// square around a point given in degrees/minutes South and West.
const LOT_HALF_SIDE_DEG = 0.005;
const lotSquare = (
  latDeg: number,
  latMin: number,
  lonDeg: number,
  lonMin: number,
): string => {
  const lat = -(latDeg + latMin / 60);
  const lon = -(lonDeg + lonMin / 60);
  const d = LOT_HALF_SIDE_DEG;
  const round = (v: number): number => Math.round(v * 1e6) / 1e6;
  return JSON.stringify(
    [
      [lat + d, lon - d],
      [lat + d, lon + d],
      [lat - d, lon + d],
      [lat - d, lon - d],
    ].map(([a, b]) => [round(a), round(b)]),
  );
};

// The bootstrap rows occupy ids 1..4 (tenant, firma, admin user, admin
// membership) and demo rows start at 100, so 6..9 are free for the
// agronomist and productor bootstraps.
const INGENIERO_USER_ID = did(6);
const INGENIERO_USER_COMPANY_ID = did(7);
const PRODUCTOR_USER_ID = did(8);
const PRODUCTOR_USER_COMPANY_ID = did(9);
// 10..13 are also free: supervisor and operario bootstraps (user manuals).
const SUPERVISOR_USER_ID = did(10);
const SUPERVISOR_USER_COMPANY_ID = did(11);
const OPERARIO_USER_ID = did(12);
const OPERARIO_USER_COMPANY_ID = did(13);

const lotPolygon = (
  latDeg: number,
  latMin: number,
  lonDeg: number,
  lonMin: number,
) => {
  const lat = -(latDeg + latMin / 60);
  const lon = -(lonDeg + lonMin / 60);
  const d = LOT_HALF_SIDE_DEG;
  const round = (v: number): number => Math.round(v * 1e6) / 1e6;
  const ring: [number, number][] = [
    [round(lon - d), round(lat + d)],
    [round(lon + d), round(lat + d)],
    [round(lon + d), round(lat - d)],
    [round(lon - d), round(lat - d)],
    [round(lon - d), round(lat + d)],
  ];
  return { type: 'Polygon', coordinates: [ring] };
};

// Lots of the same farm sit edge to edge like a real field instead of being
// scattered squares. `lotBlock` builds a grid anchored at the first lot's
// center: `row` moves south, `column` moves east, one ~1 km square per cell.
const lotBlock = (
  latDeg: number,
  latMin: number,
  lonDeg: number,
  lonMin: number,
) => {
  const centerLat = -(latDeg + latMin / 60);
  const centerLon = -(lonDeg + lonMin / 60);
  const d = LOT_HALF_SIDE_DEG;
  const round = (v: number): number => Math.round(v * 1e6) / 1e6;
  return (row: number, column: number) => {
    const lat = centerLat - row * d * 2;
    const lon = centerLon + column * d * 2;
    const north = round(lat + d);
    const south = round(lat - d);
    const west = round(lon - d);
    const east = round(lon + d);
    return {
      coords: JSON.stringify([
        [north, west],
        [north, east],
        [south, east],
        [south, west],
      ]),
      polygon: {
        type: 'Polygon',
        coordinates: [
          [
            [west, north],
            [east, north],
            [east, south],
            [west, south],
            [west, north],
          ],
        ],
      },
    };
  };
};

// Estancia Eliggi's lots were delimited by hand in the local environment; keep
// those exact polygons so re-seeding does not undo the edit. They already sit
// edge to edge as one block.
const ELIGGI_EDITED_LOT_POLYGONS = [
  {
    type: 'Polygon',
    coordinates: [
      [
        [-62.297244071960456, -33.35718340423641],
        [-62.290763854980476, -33.35836629530471],
        [-62.29222297668458, -33.364119218064715],
        [-62.298789024353034, -33.36277511128234],
        [-62.297244071960456, -33.35718340423641],
      ],
    ],
  },
  {
    type: 'Polygon',
    coordinates: [
      [
        [-62.29071021080018, -33.358397659621815],
        [-62.28399395942689, -33.35962533972538],
        [-62.28537797927857, -33.36538265950884],
        [-62.29211568832398, -33.36416402126655],
        [-62.29071021080018, -33.358397659621815],
      ],
    ],
  },
  {
    type: 'Polygon',
    coordinates: [
      [
        [-62.29546308517457, -33.36357261714473],
        [-62.28537797927857, -33.365409541042375],
        [-62.286815643310554, -33.37102759928787],
        [-62.29692220687866, -33.36916391364028],
        [-62.29546308517457, -33.36357261714473],
      ],
    ],
  },
  {
    type: 'Polygon',
    coordinates: [
      [
        [-62.30039834976197, -33.36868006564578],
        [-62.2937035560608, -33.36988072053749],
        [-62.29509294033051, -33.37545593254638],
        [-62.301739454269416, -33.37427327380226],
        [-62.30039834976197, -33.36868006564578],
      ],
    ],
  },
];

async function main(): Promise<void> {
  const prisma = new PrismaClient({
    adapter: new PrismaPg(process.env.DATABASE_URL!),
  });

  try {
    // Wipe demo data in reverse-FK order. The tenant bootstrap rows (Tenant,
    // Company, User, UserCompany) are preserved and upserted right after.
    await prisma.$transaction([
      prisma.cheque.deleteMany(),
      prisma.echeq.deleteMany(),
      prisma.payment.deleteMany(),
      prisma.invoiceItem.deleteMany(),
      prisma.invoice.deleteMany(),
      prisma.photo.deleteMany(),
      prisma.dailyReportItem.deleteMany(),
      prisma.dailyReportValuation.deleteMany(),
      prisma.dailyReport.deleteMany(),
      prisma.tariff.deleteMany(),
      prisma.expenseSuggestion.deleteMany(),
      prisma.expense.deleteMany(),
      prisma.expenseCategory.deleteMany(),
      prisma.machineUsage.deleteMany(),
      prisma.machineActivity.deleteMany(),
      prisma.receptionItem.deleteMany(),
      prisma.reception.deleteMany(),
      prisma.stock.deleteMany(),
      prisma.recipeItem.deleteMany(),
      prisma.recipe.deleteMany(),
      prisma.livestockMovement.deleteMany(),
      prisma.weightRecord.deleteMany(),
      prisma.livestockEvent.deleteMany(),
      prisma.livestock.deleteMany(),
      prisma.machine.deleteMany(),
      prisma.task.deleteMany(),
      prisma.laborType.deleteMany(),
      prisma.lot.deleteMany(),
      prisma.farm.deleteMany(),
      prisma.client.deleteMany(),
      prisma.input.deleteMany(),
    ]);

    // --- Bootstrap: tenant -> firma -> user -> membership -------------------
    await prisma.tenant.upsert({
      where: { id: TENANT_ID },
      update: { name: TENANT_NAME },
      create: { id: TENANT_ID, name: TENANT_NAME },
    });

    await prisma.company.upsert({
      where: { id: COMPANY_ID },
      update: { name: COMPANY_NAME, tenantId: TENANT_ID },
      create: {
        id: COMPANY_ID,
        tenantId: TENANT_ID,
        name: COMPANY_NAME,
        cuit: COMPANY_CUIT,
      },
    });

    const passwordHash = await argon2.hash(ADMIN_PASSWORD);

    await prisma.user.upsert({
      where: { id: USER_ID },
      update: { tenantId: TENANT_ID, passwordHash, active: true },
      create: {
        id: USER_ID,
        tenantId: TENANT_ID,
        email: ADMIN_EMAIL,
        username: ADMIN_USERNAME,
        passwordHash,
        role: 'ADMIN',
      },
    });

    // Without an active membership the user has no `firmaId` and cannot log in.
    await prisma.userCompany.upsert({
      where: { userId_companyId: { userId: USER_ID, companyId: COMPANY_ID } },
      update: { role: 'ADMIN', active: true },
      create: {
        id: USER_COMPANY_ID,
        userId: USER_ID,
        companyId: COMPANY_ID,
        role: 'ADMIN',
      },
    });

    // Bootstrap the agronomist (INGENIERO) with the same upsert style as the
    // admin. The password is required from the environment, with no hardcoded
    // fallback, so a missing SEED_INGENIERO_PASSWORD fails loudly.
    const ingenieroPasswordHash = await argon2.hash(INGENIERO_PASSWORD);

    await prisma.user.upsert({
      where: { id: INGENIERO_USER_ID },
      update: { tenantId: TENANT_ID, passwordHash: ingenieroPasswordHash, active: true },
      create: {
        id: INGENIERO_USER_ID,
        tenantId: TENANT_ID,
        email: INGENIERO_EMAIL,
        username: INGENIERO_USERNAME,
        passwordHash: ingenieroPasswordHash,
        role: 'INGENIERO',
      },
    });

    await prisma.userCompany.upsert({
      where: { userId_companyId: { userId: INGENIERO_USER_ID, companyId: COMPANY_ID } },
      update: { role: 'INGENIERO', active: true },
      create: {
        id: INGENIERO_USER_COMPANY_ID,
        userId: INGENIERO_USER_ID,
        companyId: COMPANY_ID,
        role: 'INGENIERO',
      },
    });

    const productorPasswordHash = await argon2.hash(PRODUCTOR_PASSWORD);

    await prisma.user.upsert({
      where: { id: PRODUCTOR_USER_ID },
      update: { tenantId: TENANT_ID, passwordHash: productorPasswordHash, active: true },
      create: {
        id: PRODUCTOR_USER_ID,
        tenantId: TENANT_ID,
        email: PRODUCTOR_EMAIL,
        username: PRODUCTOR_USERNAME,
        passwordHash: productorPasswordHash,
        role: 'PRODUCTOR',
      },
    });

    await prisma.userCompany.upsert({
      where: { userId_companyId: { userId: PRODUCTOR_USER_ID, companyId: COMPANY_ID } },
      update: { role: 'PRODUCTOR', active: true },
      create: {
        id: PRODUCTOR_USER_COMPANY_ID,
        userId: PRODUCTOR_USER_ID,
        companyId: COMPANY_ID,
        role: 'PRODUCTOR',
      },
    });

    // Supervisor (administrative data entry) and field operator, so every
    // staff role has a login. Same pattern as the productor bootstrap.
    for (const staff of [
      {
        userId: SUPERVISOR_USER_ID,
        userCompanyId: SUPERVISOR_USER_COMPANY_ID,
        email: SUPERVISOR_EMAIL,
        username: SUPERVISOR_USERNAME,
        password: SUPERVISOR_PASSWORD,
        role: 'SUPERVISOR' as const,
      },
      {
        userId: OPERARIO_USER_ID,
        userCompanyId: OPERARIO_USER_COMPANY_ID,
        email: OPERARIO_EMAIL,
        username: OPERARIO_USERNAME,
        password: OPERARIO_PASSWORD,
        role: 'OPERARIO' as const,
      },
    ]) {
      const staffPasswordHash = await argon2.hash(staff.password);

      await prisma.user.upsert({
        where: { id: staff.userId },
        update: { tenantId: TENANT_ID, passwordHash: staffPasswordHash, active: true },
        create: {
          id: staff.userId,
          tenantId: TENANT_ID,
          email: staff.email,
          username: staff.username,
          passwordHash: staffPasswordHash,
          role: staff.role,
        },
      });

      await prisma.userCompany.upsert({
        where: { userId_companyId: { userId: staff.userId, companyId: COMPANY_ID } },
        update: { role: staff.role, active: true },
        create: {
          id: staff.userCompanyId,
          userId: staff.userId,
          companyId: COMPANY_ID,
          role: staff.role,
        },
      });
    }

    // --- Catalogos (tenant-owned) ------------------------------------------
    const clientEliggi = await prisma.client.create({
      data: {
        id: did(101),
        tenantId: TENANT_ID,
        name: 'Eliggi Producciones',
        firstName: 'Juan',
        lastName: 'Eliggi',
        cuit: '30-71234567-8',
        userId: PRODUCTOR_USER_ID,
      },
    });
    const clientSur = await prisma.client.create({
      data: {
        id: did(102),
        tenantId: TENANT_ID,
        name: 'Agro del Sur S.A.',
        cuit: '30-70987654-3',
      },
    });

    for (const name of INPUT_CATEGORY_DEFAULTS) {
      await prisma.inputCategory.upsert({
        where: { tenantId_name: { tenantId: TENANT_ID, name } },
        update: {},
        create: { tenantId: TENANT_ID, name },
      });
    }
    const categories = await prisma.inputCategory.findMany({ where: { tenantId: TENANT_ID } });
    const categoryId = (name: (typeof INPUT_CATEGORY_DEFAULTS)[number]): string => {
      const category = categories.find((candidate) => candidate.name === name);
      if (!category) throw new Error(`Missing input category ${name}`);
      return category.id;
    };

    const inputGlifosato = await prisma.input.create({
      data: { id: did(110), tenantId: TENANT_ID, name: 'Glifosato 48%', unit: 'L', categoryId: categoryId('Herbicida') },
    });
    const input24D = await prisma.input.create({
      data: { id: did(111), tenantId: TENANT_ID, name: '2,4-D', unit: 'L', categoryId: categoryId('Herbicida') },
    });
    const inputUrea = await prisma.input.create({
      data: { id: did(112), tenantId: TENANT_ID, name: 'Urea', unit: 'KG', categoryId: categoryId('Fertilizante') },
    });
    const inputAtrazina = await prisma.input.create({
      data: { id: did(113), tenantId: TENANT_ID, name: 'Atrazina', unit: 'L', categoryId: categoryId('Herbicida') },
    });
    const inputNpk = await prisma.input.create({
      data: { id: did(114), tenantId: TENANT_ID, name: 'Fertilizante NPK', unit: 'KG', categoryId: categoryId('Fertilizante') },
    });
    const inputFungicida = await prisma.input.create({
      data: { id: did(115), tenantId: TENANT_ID, name: 'Azoxistrobina + Ciproconazol', unit: 'L', categoryId: categoryId('Fungicida') },
    });
    const inputInsecticida = await prisma.input.create({
      data: { id: did(116), tenantId: TENANT_ID, name: 'Clorantraniliprol', unit: 'L', categoryId: categoryId('Insecticida') },
    });

    const laborTypePulverizacion = await prisma.laborType.create({
      data: {
        id: did(120),
        tenantId: TENANT_ID,
        name: 'Pulverización',
        description: 'Aplicación de fitosanitarios',
        // Only phytosanitary applications need a prescription; every other task
        // type keeps the default (false).
        requiresPrescription: true,
        kind: 'PULVERIZACION',
      },
    });
    const laborTypeFertilizacion = await prisma.laborType.create({
      data: {
        id: did(121),
        tenantId: TENANT_ID,
        name: 'Fertilización',
        description: 'Aporte de nutrientes',
        kind: 'FERTILIZACION',
      },
    });
    const laborTypeSiembra = await prisma.laborType.create({
      data: {
        id: did(122),
        tenantId: TENANT_ID,
        name: 'Siembra',
        description: 'Implantación de cultivo',
        kind: 'SIEMBRA',
      },
    });
    const laborTypeArranque = await prisma.laborType.create({
      data: {
        id: did(123),
        tenantId: TENANT_ID,
        name: 'Arranque de equipo',
        description: 'Puesta en marcha y checklist',
        // Equipo, no cultivo: no se clasifica en lugar de adivinar por el nombre.
        kind: 'OTRO',
      },
    });
    const laborTypeTraslado = await prisma.laborType.create({
      data: {
        id: did(124),
        tenantId: TENANT_ID,
        name: 'Traslado',
        description: 'Movimiento de hacienda',
        kind: 'OTRO',
      },
    });
    const laborTypePesaje = await prisma.laborType.create({
      data: {
        id: did(125),
        tenantId: TENANT_ID,
        name: 'Pesaje',
        description: 'Registro de peso',
        kind: 'OTRO',
      },
    });
    const laborTypeCosecha = await prisma.laborType.create({
      data: {
        id: did(126),
        tenantId: TENANT_ID,
        name: 'Cosecha',
        description: 'Recolección de grano',
        kind: 'COSECHA',
      },
    });

    // --- Finanzas: categorias de gasto y tarifario de ejemplo (Sprint 4) -----
    // Las categorias son del tenant; las tarifas, de la firma del seed. Mezcla
    // de ARS, USD y kilos de soja; Traslado cobra 0 y todas tienen precio y
    // costo (0 es valido). Los partes aprobados del seed llevan una valorizacion
    // fija (ver seed-finance-demo.ts); solo "Cosecha", sin tarifa, queda pendiente.
    await prisma.expenseCategory.createMany({
      data: [
        'Combustible',
        'Reparación',
        'Mantenimiento',
        'Flete',
        'Mano de obra',
        'Otros',
      ].map((name, index) => ({
        id: did(300 + index),
        tenantId: TENANT_ID,
        name,
      })),
    });

    const seedTariffs = [
      {
        laborTypeId: laborTypePulverizacion.id,
        price: ['12', 'KG_CEREAL', 'SOJA', 'POR_HECTAREA'],
        cost: ['8000', 'ARS', null, 'POR_HORA'],
      },
      {
        laborTypeId: laborTypeFertilizacion.id,
        price: ['9', 'USD', null, 'POR_HECTAREA'],
        cost: ['6000', 'ARS', null, 'POR_HORA'],
      },
      {
        laborTypeId: laborTypeSiembra.id,
        price: ['30', 'KG_CEREAL', 'SOJA', 'POR_HECTAREA'],
        cost: ['10000', 'ARS', null, 'POR_HORA'],
      },
      {
        laborTypeId: laborTypeArranque.id,
        price: ['25000', 'ARS', null, 'POR_HORA'],
        cost: ['12000', 'ARS', null, 'POR_HORA'],
      },
      {
        laborTypeId: laborTypeTraslado.id,
        price: ['0', 'ARS', null, 'POR_HORA'],
        cost: ['5', 'USD', null, 'POR_HORA'],
      },
      {
        laborTypeId: laborTypePesaje.id,
        price: ['15000', 'ARS', null, 'POR_HORA'],
        cost: ['0', 'ARS', null, 'POR_HORA'],
      },
    ] as const;

    await prisma.tariff.createMany({
      data: seedTariffs.map((tariff, index) => ({
        id: did(310 + index),
        companyId: COMPANY_ID,
        laborTypeId: tariff.laborTypeId,
        priceAmount: tariff.price[0],
        priceUnit: tariff.price[1],
        priceGrain: tariff.price[2],
        priceBasis: tariff.price[3],
        costAmount: tariff.cost[0],
        costUnit: tariff.cost[1],
        costGrain: tariff.cost[2],
        costBasis: tariff.cost[3],
        updatedBy: USER_ID,
      })),
    });

    // --- Campos y lotes ----------------------------------------------------
    const farmAgro = await prisma.farm.create({
      data: {
        id: did(130),
        clientId: clientEliggi.id,
        name: 'Estancia Eliggi',
        location: "33° 23' S · 62° 18' O",
        surface: 378,
      },
    });
    const farmVerde = await prisma.farm.create({
      data: {
        id: did(131),
        clientId: clientSur.id,
        name: 'Agro-Sur',
        location: "33° 41' S · 61° 55' O",
        surface: 322,
      },
    });
    const farmEsperanza = await prisma.farm.create({
      data: {
        id: did(132),
        clientId: clientEliggi.id,
        name: 'Campo La Esperanza',
        location: "33° 19' S · 62° 12' O",
        surface: 420,
      },
    });

    // Estancia Eliggi keeps the hand-delimited polygons of the local edit.
    const lotAgro1 = await prisma.lot.create({
      data: {
        id: did(140),
        farmId: farmAgro.id,
        name: 'Lote N°1',
        area: 96,
        crop: 'Soja',
        campaign: '2025/2026',
        coords: lotSquare(33, 23, 62, 18),
        polygon: ELIGGI_EDITED_LOT_POLYGONS[0],
      },
    });
    const lotAgro2 = await prisma.lot.create({
      data: {
        id: did(141),
        farmId: farmAgro.id,
        name: 'Lote N°2',
        area: 124,
        crop: 'Maíz',
        campaign: '2025/2026',
        coords: lotSquare(33, 24, 62, 17),
        polygon: ELIGGI_EDITED_LOT_POLYGONS[1],
      },
    });
    const lotAgro3 = await prisma.lot.create({
      data: {
        id: did(142),
        farmId: farmAgro.id,
        name: 'Lote N°3',
        area: 88,
        crop: 'Soja',
        campaign: '2025/2026',
        coords: lotSquare(33, 22, 62, 19),
        polygon: ELIGGI_EDITED_LOT_POLYGONS[2],
      },
    });
    const lotAgro4 = await prisma.lot.create({
      data: {
        id: did(143),
        farmId: farmAgro.id,
        name: 'Lote N°4',
        area: 70,
        crop: 'Soja',
        campaign: '2025/2026',
        coords: lotSquare(33, 25, 62, 16),
        polygon: ELIGGI_EDITED_LOT_POLYGONS[3],
      },
    });

    // Agro-Sur: three lots edge to edge.
    const agroSurBlock = lotBlock(33, 41, 61, 55);
    const verdeA = agroSurBlock(0, 0);
    const verdeB = agroSurBlock(0, 1);
    const verdeC = agroSurBlock(1, 0);
    const lotVerdeA = await prisma.lot.create({
      data: {
        id: did(144),
        farmId: farmVerde.id,
        name: 'Lote A',
        area: 150,
        crop: 'Trigo',
        campaign: '2025/2026',
        coords: verdeA.coords,
        polygon: verdeA.polygon,
      },
    });
    const lotVerdeB = await prisma.lot.create({
      data: {
        id: did(145),
        farmId: farmVerde.id,
        name: 'Lote B',
        area: 112,
        crop: 'Maíz',
        campaign: '2025/2026',
        coords: verdeB.coords,
        polygon: verdeB.polygon,
      },
    });
    const lotVerdeC = await prisma.lot.create({
      data: {
        id: did(146),
        farmId: farmVerde.id,
        name: 'Lote C',
        area: 60,
        crop: 'Girasol',
        campaign: '2025/2026',
        coords: verdeC.coords,
        polygon: verdeC.polygon,
      },
    });

    // Campo La Esperanza: five lots edge to edge in a 2x3 block.
    const esperanzaBlock = lotBlock(33, 18, 62, 12);
    const esperanzaNorte = esperanzaBlock(0, 0);
    const esperanzaSur = esperanzaBlock(0, 1);
    const esperanzaEste = esperanzaBlock(1, 0);
    const esperanzaReserva = esperanzaBlock(1, 1);
    const esperanzaOeste = esperanzaBlock(2, 0);
    const lotEsperanzaNorte = await prisma.lot.create({
      data: {
        id: did(147),
        farmId: farmEsperanza.id,
        name: 'Lote Norte',
        area: 110,
        crop: 'Trigo',
        campaign: '2025/2026',
        coords: esperanzaNorte.coords,
        polygon: esperanzaNorte.polygon,
      },
    });
    const lotEsperanzaSur = await prisma.lot.create({
      data: {
        id: did(148),
        farmId: farmEsperanza.id,
        name: 'Lote Sur',
        area: 95,
        crop: 'Girasol',
        campaign: '2025/2026',
        coords: esperanzaSur.coords,
        polygon: esperanzaSur.polygon,
      },
    });
    const lotEsperanzaEste = await prisma.lot.create({
      data: {
        id: did(149),
        farmId: farmEsperanza.id,
        name: 'Lote Este',
        area: 75,
        crop: 'Maíz',
        campaign: '2025/2026',
        coords: esperanzaEste.coords,
        polygon: esperanzaEste.polygon,
      },
    });
    await prisma.lot.create({
      data: {
        id: did(500),
        farmId: farmEsperanza.id,
        name: 'Lote Reserva',
        area: 60,
        crop: null,
        campaign: '2025/2026',
        coords: esperanzaReserva.coords,
        polygon: esperanzaReserva.polygon,
      },
    });
    const lotEsperanzaOeste = await prisma.lot.create({
      data: {
        id: did(501),
        farmId: farmEsperanza.id,
        name: 'Lote Oeste',
        area: 80,
        crop: 'Trigo',
        campaign: '2024/2025',
        active: false,
        coords: esperanzaOeste.coords,
        polygon: esperanzaOeste.polygon,
      },
    });

    // --- Tareas (pre-Sprint 2) --------------------------------------------
    const taskPulvAgro1 = await prisma.task.create({
      data: {
        id: did(150),
        lotId: lotAgro1.id,
        laborTypeId: laborTypePulverizacion.id,
        status: 'FINALIZADA',
        // Requires-prescription type: set the status explicitly, never rely on
        // the model default. Historical completed spray.
        prescriptionStatus: 'CON_RECETA',
        startedAt: new Date('2026-09-02T06:00:00'),
        finishedAt: new Date('2026-09-02T12:30:00'),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskFertAgro2 = await prisma.task.create({
      data: {
        id: did(151),
        lotId: lotAgro2.id,
        laborTypeId: laborTypeFertilizacion.id,
        status: 'FINALIZADA',
        startedAt: new Date('2026-09-03T07:00:00'),
        finishedAt: new Date('2026-09-03T11:00:00'),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskSiembraAgro3 = await prisma.task.create({
      data: {
        id: did(152),
        lotId: lotAgro3.id,
        laborTypeId: laborTypeSiembra.id,
        status: 'FINALIZADA',
        startedAt: new Date('2026-09-04T06:30:00'),
        finishedAt: new Date('2026-09-04T15:00:00'),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskPulvAgro4 = await prisma.task.create({
      data: {
        id: did(153),
        lotId: lotAgro4.id,
        laborTypeId: laborTypePulverizacion.id,
        status: 'EN_PROGRESO',
        // The prescribed case: this task carries the demo recipe below.
        prescriptionStatus: 'CON_RECETA',
        startedAt: new Date('2026-09-05T08:00:00'),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskArranqueVerdeA = await prisma.task.create({
      data: {
        id: did(154),
        lotId: lotVerdeA.id,
        laborTypeId: laborTypeArranque.id,
        status: 'FINALIZADA',
        startedAt: new Date('2026-09-06T07:30:00'),
        finishedAt: new Date('2026-09-06T09:30:00'),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    await prisma.task.create({
      data: {
        id: did(155),
        lotId: lotVerdeB.id,
        laborTypeId: laborTypeFertilizacion.id,
        status: 'PENDIENTE',
        startedAt: new Date('2026-09-07T07:00:00'),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    await prisma.task.create({
      data: {
        id: did(156),
        lotId: lotVerdeC.id,
        laborTypeId: laborTypeTraslado.id,
        status: 'FINALIZADA',
        startedAt: new Date('2026-09-08T09:00:00'),
        finishedAt: new Date('2026-09-08T10:30:00'),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const daysAgo = (days: number, hours = 8): Date => {
      const date = new Date();
      date.setDate(date.getDate() - days);
      date.setHours(hours, 0, 0, 0);
      return date;
    };
    const daysFromNow = (days: number, hours = 8): Date => {
      const date = new Date();
      date.setDate(date.getDate() + days);
      date.setHours(hours, 0, 0, 0);
      return date;
    };
    const taskSiembraVerdeA = await prisma.task.create({
      data: {
        id: did(157),
        lotId: lotVerdeA.id,
        laborTypeId: laborTypeSiembra.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(28, 7),
        finishedAt: daysAgo(28, 16),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskCosechaAgro3 = await prisma.task.create({
      data: {
        id: did(158),
        lotId: lotAgro3.id,
        laborTypeId: laborTypeCosecha.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(5, 8),
        finishedAt: daysAgo(5, 17),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskCosechaVerdeC = await prisma.task.create({
      data: {
        id: did(159),
        lotId: lotVerdeC.id,
        laborTypeId: laborTypeCosecha.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(2, 9),
        finishedAt: daysAgo(2, 16),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskSiembraAgro1 = await prisma.task.create({
      data: {
        id: did(510),
        lotId: lotAgro1.id,
        laborTypeId: laborTypeSiembra.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(49, 7),
        finishedAt: daysAgo(49, 15),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskSiembraAgro2 = await prisma.task.create({
      data: {
        id: did(511),
        lotId: lotAgro2.id,
        laborTypeId: laborTypeSiembra.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(41, 7),
        finishedAt: daysAgo(41, 17),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskSiembraAgro4 = await prisma.task.create({
      data: {
        id: did(512),
        lotId: lotAgro4.id,
        laborTypeId: laborTypeSiembra.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(27, 7),
        finishedAt: daysAgo(27, 14),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskPulvAgro1Recent = await prisma.task.create({
      data: {
        id: did(513),
        lotId: lotAgro1.id,
        laborTypeId: laborTypePulverizacion.id,
        status: 'FINALIZADA',
        prescriptionStatus: 'CON_RECETA',
        startedAt: daysAgo(8, 7),
        finishedAt: daysAgo(8, 12),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskFertAgro1 = await prisma.task.create({
      data: {
        id: did(514),
        lotId: lotAgro1.id,
        laborTypeId: laborTypeFertilizacion.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(1, 7),
        finishedAt: daysAgo(1, 13),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskPulvAgro2 = await prisma.task.create({
      data: {
        id: did(515),
        lotId: lotAgro2.id,
        laborTypeId: laborTypePulverizacion.id,
        status: 'FINALIZADA',
        prescriptionStatus: 'CON_RECETA',
        startedAt: daysAgo(1, 8),
        finishedAt: daysAgo(1, 14),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskCosechaAgro2 = await prisma.task.create({
      data: {
        id: did(516),
        lotId: lotAgro2.id,
        laborTypeId: laborTypeCosecha.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(1, 9),
        finishedAt: daysAgo(1, 18),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskSiembraEspNorte = await prisma.task.create({
      data: {
        id: did(517),
        lotId: lotEsperanzaNorte.id,
        laborTypeId: laborTypeSiembra.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(44, 7),
        finishedAt: daysAgo(44, 16),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskFertEspNorte = await prisma.task.create({
      data: {
        id: did(518),
        lotId: lotEsperanzaNorte.id,
        laborTypeId: laborTypeFertilizacion.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(16, 7),
        finishedAt: daysAgo(16, 13),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskCosechaEspNorte = await prisma.task.create({
      data: {
        id: did(519),
        lotId: lotEsperanzaNorte.id,
        laborTypeId: laborTypeCosecha.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(2, 8),
        finishedAt: daysAgo(2, 17),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskSiembraEspSur = await prisma.task.create({
      data: {
        id: did(520),
        lotId: lotEsperanzaSur.id,
        laborTypeId: laborTypeSiembra.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(30, 7),
        finishedAt: daysAgo(30, 15),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskCosechaEspSur = await prisma.task.create({
      data: {
        id: did(521),
        lotId: lotEsperanzaSur.id,
        laborTypeId: laborTypeCosecha.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(0, 6),
        finishedAt: daysAgo(0, 14),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskSiembraEspEste = await prisma.task.create({
      data: {
        id: did(522),
        lotId: lotEsperanzaEste.id,
        laborTypeId: laborTypeSiembra.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(2, 7),
        finishedAt: daysAgo(2, 14),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskSiembraEspOeste = await prisma.task.create({
      data: {
        id: did(523),
        lotId: lotEsperanzaOeste.id,
        laborTypeId: laborTypeSiembra.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(58, 7),
        finishedAt: daysAgo(58, 15),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskCosechaEspOeste = await prisma.task.create({
      data: {
        id: did(524),
        lotId: lotEsperanzaOeste.id,
        laborTypeId: laborTypeCosecha.id,
        status: 'FINALIZADA',
        startedAt: daysAgo(55, 8),
        finishedAt: daysAgo(55, 16),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskPulvAgro1Plan = await prisma.task.create({
      data: {
        id: did(530),
        lotId: lotAgro1.id,
        laborTypeId: laborTypePulverizacion.id,
        status: 'PENDIENTE',
        prescriptionStatus: 'CON_RECETA',
        startedAt: daysFromNow(2, 8),
        operators: { connect: [{ id: USER_ID }] },
      },
    });

    // --- Tareas de hoy (tablero en vivo) ----------------------------------
    // Dates are computed at seed time so the board always shows current-day
    // tasks, regardless of when the seed runs. Mixed statuses across both
    // campos keep the operator assignment visible in the board. did(271),
    // did(274) and did(531) are also assigned to the field operator, so the
    // mobile app has open tasks (one with a recipe) after a real login.
    const todayAt = (hours: number, minutes: number): Date => {
      const date = new Date();
      date.setHours(hours, minutes, 0, 0);
      return date;
    };

    await prisma.task.create({
      data: {
        id: did(270),
        lotId: lotAgro1.id,
        laborTypeId: laborTypePulverizacion.id,
        status: 'PENDIENTE',
        // The pending-prescription case: a today, still-pending spray with no
        // recipe yet, so it shows up in the agronomist's inbox.
        prescriptionStatus: 'SIN_RECETA',
        startedAt: todayAt(7, 0),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    await prisma.task.create({
      data: {
        id: did(271),
        lotId: lotAgro2.id,
        laborTypeId: laborTypeFertilizacion.id,
        status: 'EN_PROGRESO',
        startedAt: todayAt(8, 30),
        operators: { connect: [{ id: USER_ID }, { id: OPERARIO_USER_ID }] },
      },
    });
    await prisma.task.create({
      data: {
        id: did(272),
        lotId: lotVerdeA.id,
        laborTypeId: laborTypeSiembra.id,
        status: 'FINALIZADA',
        startedAt: todayAt(6, 0),
        finishedAt: todayAt(11, 30),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    await prisma.task.create({
      data: {
        id: did(273),
        lotId: lotVerdeB.id,
        laborTypeId: laborTypeArranque.id,
        status: 'EN_PROGRESO',
        startedAt: todayAt(9, 15),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    await prisma.task.create({
      data: {
        id: did(274),
        lotId: lotVerdeC.id,
        laborTypeId: laborTypePesaje.id,
        status: 'PENDIENTE',
        startedAt: todayAt(13, 0),
        operators: { connect: [{ id: USER_ID }, { id: OPERARIO_USER_ID }] },
      },
    });
    await prisma.task.create({
      data: {
        id: did(525),
        lotId: lotAgro3.id,
        laborTypeId: laborTypeCosecha.id,
        status: 'FINALIZADA',
        startedAt: todayAt(6, 30),
        finishedAt: todayAt(11, 15),
        operators: { connect: [{ id: USER_ID }] },
      },
    });
    const taskPulvEspNorteToday = await prisma.task.create({
      data: {
        id: did(531),
        lotId: lotEsperanzaNorte.id,
        laborTypeId: laborTypePulverizacion.id,
        status: 'EN_PROGRESO',
        prescriptionStatus: 'CON_RECETA',
        startedAt: todayAt(9, 45),
        operators: { connect: [{ id: USER_ID }, { id: OPERARIO_USER_ID }] },
      },
    });
    await prisma.task.create({
      data: {
        id: did(526),
        lotId: lotEsperanzaSur.id,
        laborTypeId: laborTypeCosecha.id,
        status: 'PENDIENTE',
        startedAt: todayAt(14, 30),
        operators: { connect: [{ id: USER_ID }] },
      },
    });

    // --- Receta fitosanitaria de ejemplo (feature de recetas) -------------
    // Demo intent: every task whose type requires a prescription gets its
    // prescriptionStatus set explicitly above, so the console always has
    // content: did(270) is the pending SIN_RECETA case (agronomist inbox) and
    // did(153) is the CON_RECETA case, which carries the single seeded recipe
    // below. Item rows use existing inputs and mix both dosage bases so the UI
    // can render POR_HECTAREA and CONCENTRACION at once.
    await prisma.recipe.create({
      data: {
        id: did(280),
        lotId: lotAgro4.id,
        taskId: taskPulvAgro4.id,
        date: daysAgo(11, 7),
        status: 'ACTIVA',
        observations: 'Aplicacion de barbecho corto previo a la siembra',
        pest: 'Malezas de hoja ancha',
        crop: 'Soja',
        reapplicationIntervalDays: 15,
        reapplicationDate: daysFromNow(4, 7),
        sprayVolume: 120,
        sprayVolumeUnit: 'L/ha',
        items: {
          create: [
            {
              id: did(281),
              inputId: inputGlifosato.id,
              dose: 3,
              dosageBasis: 'POR_HECTAREA',
              unit: inputGlifosato.unit,
              loadOrder: 1,
            },
            {
              id: did(282),
              inputId: input24D.id,
              dose: 0.8,
              dosageBasis: 'POR_HECTAREA',
              unit: input24D.unit,
              loadOrder: 2,
            },
            {
              id: did(283),
              inputId: inputUrea.id,
              dose: 1,
              dosageBasis: 'CONCENTRACION',
              unit: inputUrea.unit,
              loadOrder: 3,
            },
          ],
        },
      },
    });
    await prisma.recipe.create({
      data: {
        id: did(580),
        lotId: lotAgro1.id,
        taskId: taskPulvAgro1Plan.id,
        date: daysAgo(2, 8),
        status: 'ACTIVA',
        observations: 'Control preventivo de malezas y chinche en estadio vegetativo',
        pest: 'Yuyo colorado y chinche',
        crop: 'Soja',
        reapplicationIntervalDays: 14,
        reapplicationDate: daysFromNow(12, 8),
        sprayVolume: 100,
        sprayVolumeUnit: 'L/ha',
        items: {
          create: [
            {
              id: did(581),
              inputId: inputGlifosato.id,
              dose: 2.5,
              dosageBasis: 'POR_HECTAREA',
              unit: inputGlifosato.unit,
              loadOrder: 1,
            },
            {
              id: did(582),
              inputId: input24D.id,
              dose: 1,
              dosageBasis: 'POR_HECTAREA',
              unit: input24D.unit,
              loadOrder: 2,
            },
            {
              id: did(583),
              inputId: inputInsecticida.id,
              dose: 0.15,
              dosageBasis: 'POR_HECTAREA',
              unit: inputInsecticida.unit,
              loadOrder: 3,
            },
          ],
        },
      },
    });
    await prisma.recipe.create({
      data: {
        id: did(585),
        lotId: lotEsperanzaNorte.id,
        taskId: taskPulvEspNorteToday.id,
        date: daysAgo(6, 7),
        status: 'ACTIVA',
        observations: 'Control foliar y refuerzo nutricional previo a llenado',
        pest: 'Mancha amarilla y roya',
        crop: 'Trigo',
        reapplicationIntervalDays: 5,
        reapplicationDate: daysAgo(1, 9),
        sprayVolume: 150,
        sprayVolumeUnit: 'L/ha',
        items: {
          create: [
            {
              id: did(586),
              inputId: inputFungicida.id,
              dose: 0.5,
              dosageBasis: 'POR_HECTAREA',
              unit: inputFungicida.unit,
              loadOrder: 1,
            },
            {
              id: did(587),
              inputId: inputUrea.id,
              dose: 2,
              dosageBasis: 'CONCENTRACION',
              unit: inputUrea.unit,
              loadOrder: 2,
            },
          ],
        },
      },
    });

    // --- Partes diarios: 3 pendientes, 1 aprobado, 1 rechazado ------------
    const reportPendiente1 = await prisma.dailyReport.create({
      data: {
        id: did(160),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskPulvAgro1.id,
        lotId: lotAgro1.id,
        laborTypeId: laborTypePulverizacion.id,
        date: new Date('2026-09-02T00:00:00'),
        hectares: 96,
        hours: 6.5,
        status: 'PENDIENTE_APROBACION',
        items: {
          create: [
            { id: did(170), inputId: inputGlifosato.id, quantity: 120, unit: inputGlifosato.unit },
            { id: did(171), inputId: input24D.id, quantity: 45, unit: input24D.unit },
          ],
        },
      },
    });

    await prisma.dailyReport.create({
      data: {
        id: did(161),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskFertAgro2.id,
        lotId: lotAgro2.id,
        laborTypeId: laborTypeFertilizacion.id,
        date: new Date('2026-09-03T00:00:00'),
        hectares: 124,
        hours: 4,
        status: 'PENDIENTE_APROBACION',
        items: {
          create: [
            { id: did(172), inputId: inputUrea.id, quantity: 300, unit: inputUrea.unit },
            { id: did(173), inputId: inputNpk.id, quantity: 150, unit: inputNpk.unit },
          ],
        },
      },
    });

    await prisma.dailyReport.create({
      data: {
        id: did(162),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskSiembraAgro3.id,
        lotId: lotAgro3.id,
        laborTypeId: laborTypeSiembra.id,
        date: new Date('2026-09-04T00:00:00'),
        hectares: 88,
        hours: 8.5,
        status: 'PENDIENTE_APROBACION',
        items: {
          create: [
            { id: did(174), inputId: inputAtrazina.id, quantity: 60, unit: inputAtrazina.unit },
          ],
        },
      },
    });

    const reportAprobado = await prisma.dailyReport.create({
      data: {
        id: did(163),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskPulvAgro4.id,
        lotId: lotAgro4.id,
        laborTypeId: laborTypePulverizacion.id,
        date: new Date('2026-09-05T00:00:00'),
        hectares: 70,
        hours: 5,
        status: 'APROBADO',
        approvedAt: new Date('2026-09-06T09:00:00'),
        approvedBy: USER_ID,
        items: {
          create: [
            { id: did(175), inputId: inputGlifosato.id, quantity: 90, unit: inputGlifosato.unit },
            { id: did(176), inputId: input24D.id, quantity: 30, unit: input24D.unit },
            { id: did(177), inputId: inputUrea.id, quantity: 50, unit: inputUrea.unit },
          ],
        },
      },
    });

    await prisma.dailyReport.create({
      data: {
        id: did(164),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskArranqueVerdeA.id,
        lotId: lotVerdeA.id,
        laborTypeId: laborTypeArranque.id,
        date: new Date('2026-09-06T00:00:00'),
        hectares: 150,
        hours: 2,
        status: 'RECHAZADO',
        rejectionReason: 'Falta el detalle de combustible y las horas de operación de la máquina',
        items: {
          create: [
            { id: did(178), inputId: inputNpk.id, quantity: 25, unit: inputNpk.unit },
          ],
        },
      },
    });

    // --- Finanzas: datos de prueba para la calculadora y la facturacion ----
    // El plan vive en seed-finance-demo.ts (modulo puro, con tests): mas
    // clientes, campos y lotes, partes aprobados con su valorizacion fija
    // (calculada con computeValuation sobre un mercado de ejemplo), gastos,
    // facturas, cobros, cheques y eCheqs. Aca solo se escriben, en orden de FK.
    const finance = buildFinanceDemoData({
      tenantId: TENANT_ID,
      companyId: COMPANY_ID,
      userId: USER_ID,
      lotSquare,
      clients: { eliggi: clientEliggi.id, sur: clientSur.id },
      farms: { agro: farmAgro.id, verde: farmVerde.id },
      lots: {
        agro1: lotAgro1,
        agro2: lotAgro2,
        agro3: lotAgro3,
        agro4: lotAgro4,
        verdeA: lotVerdeA,
        verdeB: lotVerdeB,
        verdeC: lotVerdeC,
      },
      laborTypes: {
        pulverizacion: laborTypePulverizacion.id,
        fertilizacion: laborTypeFertilizacion.id,
        siembra: laborTypeSiembra.id,
        arranque: laborTypeArranque.id,
        traslado: laborTypeTraslado.id,
        pesaje: laborTypePesaje.id,
      },
      cosechaLaborTypeId: laborTypeCosecha.id,
      expenseCategories: {
        Combustible: did(300),
        Reparación: did(301),
        Mantenimiento: did(302),
        Flete: did(303),
        'Mano de obra': did(304),
        Otros: did(305),
      },
      tariffs: seedTariffs.map((tariff, index) => ({
        id: did(310 + index),
        laborTypeId: tariff.laborTypeId,
        price: tariff.price,
        cost: tariff.cost,
      })),
      existingApprovedReport: reportAprobado,
    });

    await prisma.client.createMany({ data: finance.clients });
    await prisma.farm.createMany({ data: finance.farms });
    await prisma.lot.createMany({ data: finance.lots });
    for (const { operatorIds, ...task } of finance.tasks) {
      await prisma.task.create({
        data: { ...task, operators: { connect: operatorIds.map((id) => ({ id })) } },
      });
    }
    await prisma.dailyReport.createMany({ data: finance.dailyReports });
    await prisma.dailyReportValuation.createMany({ data: finance.valuations });
    await prisma.expense.createMany({ data: finance.expenses });
    await prisma.invoice.createMany({ data: finance.invoices });
    await prisma.invoiceItem.createMany({ data: finance.invoiceItems });
    await prisma.payment.createMany({ data: finance.payments });
    await prisma.cheque.createMany({ data: finance.cheques });
    await prisma.echeq.createMany({ data: finance.echeqs });

    // --- Partes aprobados de campaña (siembra, fertilización y cosecha) ---
    await prisma.dailyReport.create({
      data: {
        id: did(300),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskSiembraAgro3.id,
        lotId: lotAgro3.id,
        laborTypeId: laborTypeSiembra.id,
        date: daysAgo(32, 0),
        hectares: 88,
        hours: 7.5,
        crop: 'Soja',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(31, 10),
        approvedBy: USER_ID,
        items: {
          create: [
            { id: did(310), inputId: inputAtrazina.id, quantity: 88, unit: inputAtrazina.unit },
          ],
        },
      },
    });

    await prisma.dailyReport.create({
      data: {
        id: did(301),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskSiembraVerdeA.id,
        lotId: lotVerdeA.id,
        laborTypeId: laborTypeSiembra.id,
        date: daysAgo(28, 0),
        hectares: 150,
        hours: 11,
        crop: 'Trigo',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(27, 9),
        approvedBy: USER_ID,
        items: {
          create: [
            { id: did(311), inputId: inputUrea.id, quantity: 450, unit: inputUrea.unit },
          ],
        },
      },
    });

    await prisma.dailyReport.create({
      data: {
        id: did(302),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskFertAgro2.id,
        lotId: lotAgro2.id,
        laborTypeId: laborTypeFertilizacion.id,
        date: daysAgo(18, 0),
        hectares: 124,
        hours: 6,
        crop: 'Maíz',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(17, 11),
        approvedBy: USER_ID,
        items: {
          create: [
            { id: did(312), inputId: inputUrea.id, quantity: 620, unit: inputUrea.unit },
            { id: did(313), inputId: inputNpk.id, quantity: 310, unit: inputNpk.unit },
          ],
        },
      },
    });

    await prisma.dailyReport.create({
      data: {
        id: did(303),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskPulvAgro4.id,
        lotId: lotAgro4.id,
        laborTypeId: laborTypePulverizacion.id,
        date: daysAgo(11, 0),
        hectares: 70,
        hours: 4.5,
        crop: 'Soja',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(10, 9),
        approvedBy: USER_ID,
        items: {
          create: [
            { id: did(314), inputId: inputGlifosato.id, quantity: 140, unit: inputGlifosato.unit },
          ],
        },
      },
    });

    await prisma.dailyReport.create({
      data: {
        id: did(304),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskCosechaAgro3.id,
        lotId: lotAgro3.id,
        laborTypeId: laborTypeCosecha.id,
        date: daysAgo(5, 0),
        hectares: 88,
        hours: 9,
        crop: 'Soja',
        campaign: '2025/2026',
        harvestedKg: 345000,
        status: 'APROBADO',
        approvedAt: daysAgo(4, 10),
        approvedBy: USER_ID,
      },
    });

    await prisma.dailyReport.create({
      data: {
        id: did(305),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskCosechaVerdeC.id,
        lotId: lotVerdeC.id,
        laborTypeId: laborTypeCosecha.id,
        date: daysAgo(2, 0),
        hectares: 60,
        hours: 7,
        crop: 'Girasol',
        campaign: '2025/2026',
        harvestedKg: 162000,
        status: 'APROBADO',
        approvedAt: daysAgo(1, 11),
        approvedBy: USER_ID,
      },
    });

    // --- Campaña completa para Eliggi Producciones (últimas 8 semanas + mes actual) ---
    await prisma.dailyReport.create({
      data: {
        id: did(600),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskSiembraAgro1.id,
        lotId: lotAgro1.id,
        laborTypeId: laborTypeSiembra.id,
        date: daysAgo(49, 0),
        hectares: 96,
        hours: 7.5,
        crop: 'Soja',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(48, 10),
        approvedBy: USER_ID,
        items: {
          create: [
            { id: did(640), inputId: inputAtrazina.id, quantity: 96, unit: inputAtrazina.unit },
          ],
        },
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(601),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskSiembraEspNorte.id,
        lotId: lotEsperanzaNorte.id,
        laborTypeId: laborTypeSiembra.id,
        date: daysAgo(44, 0),
        hectares: 110,
        hours: 8.5,
        crop: 'Trigo',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(43, 9),
        approvedBy: USER_ID,
        items: {
          create: [
            { id: did(641), inputId: inputUrea.id, quantity: 350, unit: inputUrea.unit },
          ],
        },
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(602),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskSiembraAgro2.id,
        lotId: lotAgro2.id,
        laborTypeId: laborTypeSiembra.id,
        date: daysAgo(41, 0),
        hectares: 124,
        hours: 9.5,
        crop: 'Maíz',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(40, 10),
        approvedBy: USER_ID,
        items: {
          create: [
            { id: did(642), inputId: inputNpk.id, quantity: 420, unit: inputNpk.unit },
          ],
        },
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(603),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskSiembraEspSur.id,
        lotId: lotEsperanzaSur.id,
        laborTypeId: laborTypeSiembra.id,
        date: daysAgo(30, 0),
        hectares: 95,
        hours: 7.5,
        crop: 'Girasol',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(29, 10),
        approvedBy: USER_ID,
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(604),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskSiembraAgro4.id,
        lotId: lotAgro4.id,
        laborTypeId: laborTypeSiembra.id,
        date: daysAgo(27, 0),
        hectares: 70,
        hours: 6,
        crop: 'Soja',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(26, 9),
        approvedBy: USER_ID,
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(605),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskFertEspNorte.id,
        lotId: lotEsperanzaNorte.id,
        laborTypeId: laborTypeFertilizacion.id,
        date: daysAgo(16, 0),
        hectares: 110,
        hours: 5.5,
        crop: 'Trigo',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(15, 11),
        approvedBy: USER_ID,
        items: {
          create: [
            { id: did(643), inputId: inputUrea.id, quantity: 550, unit: inputUrea.unit },
          ],
        },
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(606),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskPulvAgro1Recent.id,
        lotId: lotAgro1.id,
        laborTypeId: laborTypePulverizacion.id,
        date: daysAgo(8, 0),
        hectares: 96,
        hours: 4.5,
        crop: 'Soja',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(7, 10),
        approvedBy: USER_ID,
        items: {
          create: [
            { id: did(644), inputId: inputGlifosato.id, quantity: 192, unit: inputGlifosato.unit },
            { id: did(645), inputId: input24D.id, quantity: 72, unit: input24D.unit },
          ],
        },
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(607),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskSiembraEspEste.id,
        lotId: lotEsperanzaEste.id,
        laborTypeId: laborTypeSiembra.id,
        date: daysAgo(2, 0),
        hectares: 75,
        hours: 6.5,
        crop: 'Maíz',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(1, 14),
        approvedBy: USER_ID,
        items: {
          create: [
            { id: did(646), inputId: inputNpk.id, quantity: 260, unit: inputNpk.unit },
          ],
        },
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(608),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskCosechaEspNorte.id,
        lotId: lotEsperanzaNorte.id,
        laborTypeId: laborTypeCosecha.id,
        date: daysAgo(2, 0),
        hectares: 110,
        hours: 9,
        crop: 'Trigo',
        campaign: '2025/2026',
        harvestedKg: 473000,
        status: 'APROBADO',
        approvedAt: daysAgo(1, 16),
        approvedBy: USER_ID,
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(609),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskFertAgro1.id,
        lotId: lotAgro1.id,
        laborTypeId: laborTypeFertilizacion.id,
        date: daysAgo(1, 0),
        hectares: 96,
        hours: 5,
        crop: 'Soja',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(1, 18),
        approvedBy: USER_ID,
        items: {
          create: [
            { id: did(647), inputId: inputNpk.id, quantity: 380, unit: inputNpk.unit },
          ],
        },
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(610),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskPulvAgro2.id,
        lotId: lotAgro2.id,
        laborTypeId: laborTypePulverizacion.id,
        date: daysAgo(1, 0),
        hectares: 124,
        hours: 5.5,
        crop: 'Maíz',
        campaign: '2025/2026',
        status: 'APROBADO',
        approvedAt: daysAgo(0, 9),
        approvedBy: USER_ID,
        items: {
          create: [
            { id: did(648), inputId: inputAtrazina.id, quantity: 186, unit: inputAtrazina.unit },
            { id: did(649), inputId: inputInsecticida.id, quantity: 18.6, unit: inputInsecticida.unit },
          ],
        },
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(611),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskCosechaAgro2.id,
        lotId: lotAgro2.id,
        laborTypeId: laborTypeCosecha.id,
        date: daysAgo(1, 0),
        hectares: 80,
        hours: 8.5,
        crop: 'Maíz',
        campaign: '2025/2026',
        harvestedKg: 768000,
        status: 'APROBADO',
        approvedAt: daysAgo(0, 10),
        approvedBy: USER_ID,
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(612),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskCosechaEspSur.id,
        lotId: lotEsperanzaSur.id,
        laborTypeId: laborTypeCosecha.id,
        date: daysAgo(0, 0),
        hectares: 95,
        hours: 8,
        crop: 'Girasol',
        campaign: '2025/2026',
        harvestedKg: 237500,
        status: 'APROBADO',
        approvedAt: daysAgo(0, 16),
        approvedBy: USER_ID,
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(613),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskSiembraEspOeste.id,
        lotId: lotEsperanzaOeste.id,
        laborTypeId: laborTypeSiembra.id,
        date: daysAgo(58, 0),
        hectares: 80,
        hours: 6.5,
        crop: 'Trigo',
        campaign: '2024/2025',
        status: 'APROBADO',
        approvedAt: daysAgo(57, 9),
        approvedBy: USER_ID,
      },
    });
    await prisma.dailyReport.create({
      data: {
        id: did(614),
        operatorId: USER_ID,
        companyId: COMPANY_ID,
        taskId: taskCosechaEspOeste.id,
        lotId: lotEsperanzaOeste.id,
        laborTypeId: laborTypeCosecha.id,
        date: daysAgo(55, 0),
        hectares: 80,
        hours: 7,
        crop: 'Trigo',
        campaign: '2024/2025',
        harvestedKg: 312000,
        status: 'APROBADO',
        approvedAt: daysAgo(54, 11),
        approvedBy: USER_ID,
      },
    });

    // --- Recepciones de insumos (pendientes y validadas) -------------------
    await prisma.reception.create({
      data: {
        id: did(400),
        clientId: clientEliggi.id,
        date: daysAgo(35, 0),
        status: 'VALIDADA',
        validatedBy: USER_ID,
        validatedAt: daysAgo(34, 15),
        items: {
          create: [
            { id: did(401), inputId: inputGlifosato.id, quantity: 800, validatedQuantity: 800, unit: inputGlifosato.unit },
            { id: did(402), inputId: inputUrea.id, quantity: 1500, validatedQuantity: 1500, unit: inputUrea.unit },
            { id: did(403), inputId: input24D.id, quantity: 300, validatedQuantity: 300, unit: input24D.unit },
            { id: did(404), inputId: inputAtrazina.id, quantity: 400, validatedQuantity: 400, unit: inputAtrazina.unit },
          ],
        },
      },
    });
    await prisma.reception.create({
      data: {
        id: did(700),
        clientId: clientEliggi.id,
        date: daysAgo(18, 0),
        status: 'VALIDADA',
        validatedBy: USER_ID,
        validatedAt: daysAgo(17, 14),
        items: {
          create: [
            { id: did(720), inputId: inputNpk.id, quantity: 1500, validatedQuantity: 1500, unit: inputNpk.unit },
            { id: did(721), inputId: inputFungicida.id, quantity: 40, validatedQuantity: 35, unit: inputFungicida.unit },
          ],
        },
      },
    });
    await prisma.reception.create({
      data: {
        id: did(701),
        clientId: clientEliggi.id,
        date: daysAgo(1, 0),
        status: 'VALIDADA',
        validatedBy: USER_ID,
        validatedAt: daysAgo(1, 15),
        items: {
          create: [
            { id: did(722), inputId: inputInsecticida.id, quantity: 35, validatedQuantity: 33, unit: inputInsecticida.unit },
            { id: did(723), inputId: inputUrea.id, quantity: 900, validatedQuantity: 900, unit: inputUrea.unit },
          ],
        },
      },
    });
    await prisma.reception.create({
      data: {
        id: did(180),
        clientId: clientEliggi.id,
        date: daysAgo(3, 0),
        status: 'PENDIENTE_VALIDACION',
        items: {
          create: [
            { id: did(185), inputId: inputGlifosato.id, quantity: 200, unit: inputGlifosato.unit },
            { id: did(186), inputId: input24D.id, quantity: 100, unit: input24D.unit },
          ],
        },
      },
    });
    await prisma.reception.create({
      data: {
        id: did(702),
        clientId: clientEliggi.id,
        date: daysAgo(0, 0),
        status: 'PENDIENTE_VALIDACION',
        items: {
          create: [
            { id: did(724), inputId: inputFungicida.id, quantity: 45, unit: inputFungicida.unit },
          ],
        },
      },
    });
    await prisma.reception.create({
      data: {
        id: did(181),
        clientId: clientSur.id,
        date: daysAgo(2, 0),
        status: 'PENDIENTE_VALIDACION',
        items: {
          create: [
            { id: did(187), inputId: inputUrea.id, quantity: 500, unit: inputUrea.unit },
          ],
        },
      },
    });

    // --- Stock por cliente -------------------------------------------------
    // Stock de Eliggi calibrado vs recetas activas para mostrar FALTANTE, OK y SOBRANTE.
    await prisma.stock.createMany({
      data: [
        { id: did(190), clientId: clientEliggi.id, inputId: inputGlifosato.id, quantity: 280, unit: 'L' },
        { id: did(191), clientId: clientEliggi.id, inputId: input24D.id, quantity: 152, unit: 'L' },
        { id: did(192), clientId: clientEliggi.id, inputId: inputUrea.id, quantity: 1450, unit: 'KG' },
        { id: did(193), clientId: clientEliggi.id, inputId: inputAtrazina.id, quantity: 620, unit: 'L' },
        { id: did(194), clientId: clientEliggi.id, inputId: inputNpk.id, quantity: 840, unit: 'KG' },
        { id: did(730), clientId: clientEliggi.id, inputId: inputFungicida.id, quantity: 25, unit: 'L' },
        { id: did(731), clientId: clientEliggi.id, inputId: inputInsecticida.id, quantity: 14.4, unit: 'L' },
        { id: did(195), clientId: clientSur.id, inputId: inputGlifosato.id, quantity: 5000, unit: 'L' },
        { id: did(196), clientId: clientSur.id, inputId: input24D.id, quantity: 5000, unit: 'L' },
        { id: did(197), clientId: clientSur.id, inputId: inputUrea.id, quantity: 5000, unit: 'KG' },
        { id: did(198), clientId: clientSur.id, inputId: inputAtrazina.id, quantity: 5000, unit: 'L' },
        { id: did(199), clientId: clientSur.id, inputId: inputNpk.id, quantity: 5000, unit: 'KG' },
      ],
    });

    // --- Maquinaria (CUU08) ------------------------------------------------
    const machineDeere = await prisma.machine.create({
      data: {
        id: did(200),
        companyId: COMPANY_ID,
        name: 'John Deere 6130',
        brand: 'John Deere',
        status: 'ACTIVA',
      },
    });
    await prisma.machine.create({
      data: {
        id: did(201),
        companyId: COMPANY_ID,
        name: 'Case 7140',
        brand: 'Case',
        status: 'ACTIVA',
      },
    });
    const machineAgrale = await prisma.machine.create({
      data: {
        id: did(202),
        companyId: COMPANY_ID,
        name: 'Agrale 5020',
        brand: 'Agrale',
        status: 'MANTENIMIENTO',
      },
    });

    await prisma.machineActivity.createMany({
      data: [
        {
          id: did(205),
          machineId: machineDeere.id,
          companyId: COMPANY_ID,
          type: 'COMBUSTIBLE',
          date: new Date('2026-09-02T05:30:00'),
          liters: 200,
          cost: 300000,
          receipt: 'FC-0001-00001234',
        },
        {
          id: did(206),
          machineId: machineAgrale.id,
          companyId: COMPANY_ID,
          type: 'MANTENIMIENTO',
          date: new Date('2026-09-03T14:00:00'),
          spareParts: 'Filtros y aceite',
          cost: 150000,
          observations: 'Service de 500 horas',
        },
      ],
    });

    await prisma.machineUsage.create({
      data: {
        id: did(210),
        taskId: taskPulvAgro1.id,
        machineId: machineDeere.id,
        initialFuel: 80,
        finalFuel: 55,
        usageHours: 6.5,
        observations: 'Pulverización de lote N°1',
      },
    });

    // --- Ganadero (se mantiene operativo) ---------------------------------
    const animal910 = await prisma.livestock.create({
      data: {
        id: did(220),
        companyId: COMPANY_ID,
        lotId: lotAgro1.id,
        tagNumber: 'AR 0451 223 910',
        species: 'Bovino',
        breed: 'Angus',
        sex: 'H',
        birthDate: new Date('2024-03-15'),
      },
    });
    const animal933 = await prisma.livestock.create({
      data: {
        id: did(221),
        companyId: COMPANY_ID,
        lotId: lotAgro1.id,
        tagNumber: 'AR 0451 223 933',
        species: 'Bovino',
        breed: 'Angus',
        sex: 'H',
        birthDate: new Date('2024-05-02'),
      },
    });
    await prisma.livestock.create({
      data: {
        id: did(222),
        companyId: COMPANY_ID,
        lotId: lotAgro1.id,
        tagNumber: 'AR 0451 223 947',
        species: 'Bovino',
        breed: 'Angus',
        sex: 'M',
        birthDate: new Date('2023-11-20'),
      },
    });

    await prisma.livestockEvent.createMany({
      data: [
        {
          id: did(230),
          livestockId: animal933.id,
          operatorId: USER_ID,
          type: 'VACUNACION',
          observations: 'B12 · lote N°1',
          eventDate: new Date('2026-09-12T09:00:00'),
        },
        {
          id: did(231),
          livestockId: animal933.id,
          operatorId: USER_ID,
          type: 'TRATAMIENTO',
          observations: 'Dosificación antiparasitaria',
          eventDate: new Date('2026-09-02T08:00:00'),
        },
        {
          id: did(232),
          livestockId: animal910.id,
          operatorId: USER_ID,
          type: 'VACUNACION',
          observations: 'Vacuna B12',
          eventDate: new Date('2026-09-10T09:00:00'),
        },
      ],
    });

    await prisma.weightRecord.createMany({
      data: [
        { id: did(240), livestockId: animal933.id, operatorId: USER_ID, weight: 480, measuredAt: new Date('2026-09-01T10:00:00') },
        { id: did(241), livestockId: animal933.id, operatorId: USER_ID, weight: 462, measuredAt: new Date('2026-08-01T10:00:00') },
        { id: did(242), livestockId: animal933.id, operatorId: USER_ID, weight: 438, measuredAt: new Date('2026-06-15T10:00:00') },
      ],
    });

    await prisma.livestockMovement.create({
      data: {
        id: did(250),
        livestockId: animal933.id,
        lotId: lotAgro2.id,
        movementDate: new Date('2026-09-02T11:00:00'),
        observations: 'Potrero 4 → Potrero 7',
      },
    });

    // --- Fotos de partes diarios (polimorfica) ----------------------------
    await prisma.photo.createMany({
      data: [
        {
          id: did(260),
          entityType: 'PARTE_DIARIO',
          entityId: reportPendiente1.id,
          localPath: 'demo/cuaderno-parte-1.jpg',
          orderIndex: 0,
        },
        {
          id: did(261),
          entityType: 'PARTE_DIARIO',
          entityId: reportPendiente1.id,
          localPath: 'demo/cuaderno-parte-2.jpg',
          orderIndex: 1,
        },
      ],
    });

    const [
      clientCount,
      inputCount,
      laborTypeCount,
      farmCount,
      lotCount,
      taskCount,
      reportCount,
      stockCount,
    ] = await prisma.$transaction([
      prisma.client.count(),
      prisma.input.count(),
      prisma.laborType.count(),
      prisma.farm.count(),
      prisma.lot.count(),
      prisma.task.count(),
      prisma.dailyReport.count(),
      prisma.stock.count(),
    ]);

    console.log('[seed] bootstrap OK');
    console.log(`[seed] tenant : ${TENANT_NAME} (${TENANT_ID})`);
    console.log(`[seed] firma  : ${COMPANY_NAME} (${COMPANY_ID})`);
    console.log(`[seed] login  : ${ADMIN_EMAIL} / ${ADMIN_PASSWORD}`);
    console.log(`[seed] cliente: ${PRODUCTOR_EMAIL} / ${PRODUCTOR_PASSWORD}`);
    console.log(`[seed] supervisor: ${SUPERVISOR_EMAIL}`);
    console.log(`[seed] operario  : ${OPERARIO_EMAIL}`);
    console.log(
      `[seed] demo   : clients=${clientCount} inputs=${inputCount} laborTypes=${laborTypeCount} ` +
        `farms=${farmCount} lots=${lotCount} tasks=${taskCount} dailyReports=${reportCount} stocks=${stockCount}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('[seed] failed');
  console.error(error);
  process.exit(1);
});
