import { PrismaClient, PositionGroup, FeeExemptionType, SquadRole, MemberType } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Touchline database (all currency strictly Int pence)...");

  // Clean existing demo club if re-seeding
  await prisma.club.deleteMany({
    where: { slug: "oakwood-rovers-fc" },
  });

  const passwordHash = await bcrypt.hash("password123", 10);

  const managerUser = await prisma.user.upsert({
    where: { email: "manager@oakwoodfc.co.uk" },
    update: { name: "Jordan Ellis", passwordHash },
    create: {
      email: "manager@oakwoodfc.co.uk",
      name: "Jordan Ellis",
      phone: "07700 900123",
      passwordHash,
    },
  });

  const claimedPlayerUser = await prisma.user.upsert({
    where: { email: "player@oakwoodfc.co.uk" },
    update: { name: "Marcus Bennett", passwordHash },
    create: {
      email: "player@oakwoodfc.co.uk",
      name: "Marcus Bennett",
      phone: "07700 900456",
      passwordHash,
    },
  });

  const club = await prisma.club.create({
    data: {
      name: "Oakwood Rovers FC",
      slug: "oakwood-rovers-fc",
      shortName: "OAK",
      primaryHex: "#059669",
      secondaryHex: "#ffffff",
      ownerId: managerUser.id,
      memberships: {
        create: [
          { userId: managerUser.id, isAdmin: true },
          { userId: claimedPlayerUser.id, isAdmin: false },
        ],
      },
    },
  });

  // 1. Primary 11-a-side Team
  const sunday11s = await prisma.team.create({
    data: {
      clubId: club.id,
      name: "Oakwood Sunday First XI",
      slug: "oakwood-sunday-11s",
      format: "ELEVEN_A_SIDE",
      defaultDurationMins: 90,
      primaryKitHex: "#059669",
      secondaryKitHex: "#f8fafc",
      homeVenue: "Oakwood Recreation Ground, Pitch 1",
      inviteToken: "oakwood-11s-join",
      matchFeeMode: "TIERED_APPEARANCE",
      starterFeePence: 700, // £7.00
      subPlayedFeePence: 400, // £4.00
      unusedSubFeePence: 0, // £0.00
      concessionFeePence: 400, // £4.00
      guestFeePence: 800, // £8.00
      defaultPitchCostPence: 9500, // £95.00
      pitchSplitRoundUpPence: 50,
      debtAlertThresholdPence: 2500, // £25.00
      bankAccountName: "Oakwood Rovers FC",
      bankSortCode: "04-00-04",
      bankAccountNumber: "38192044",
      paymentLinkUrl: "https://monzo.me/oakwoodrovers",
    },
  });

  const season11s = await prisma.season.create({
    data: {
      teamId: sunday11s.id,
      name: "2026/27 Season",
      isActive: true,
      startDate: new Date("2026-08-15T00:00:00Z"),
    },
  });

  const [fullTier, studentTier, casualTier, allInTier] = await Promise.all([
    prisma.seasonSubTier.create({
      data: {
        seasonId: season11s.id,
        name: "Full Member",
        description: "Standard signed-on 11-a-side squad registration",
        amountPence: 6000, // £60.00
      },
    }),
    prisma.seasonSubTier.create({
      data: {
        seasonId: season11s.id,
        name: "Student / U21",
        description: "Discounted signing-on tier for students & apprentices",
        amountPence: 4000, // £40.00
      },
    }),
    prisma.seasonSubTier.create({
      data: {
        seasonId: season11s.id,
        name: "Casual / Backup",
        description: "Occasional squad cover registration",
        amountPence: 2000, // £20.00
      },
    }),
    prisma.seasonSubTier.create({
      data: {
        seasonId: season11s.id,
        name: "All-In Season Pass",
        description: "Upfront lump sum covering season registration + weekly match fees",
        amountPence: 18000, // £180.00
        exemptWeeklyMatchFee: true,
      },
    }),
  ]);

  await prisma.fineTariff.createMany({
    data: [
      {
        teamId: sunday11s.id,
        title: "Matchday No-Show",
        description: "Pulling out on the morning or not turning up after confirming",
        amountPence: 1500, // £15.00
        isNoShowDefault: true,
        sortOrder: 1,
      },
      {
        teamId: sunday11s.id,
        title: "Late to Meet",
        description: "Arriving after pre-match meet time",
        amountPence: 500, // £5.00
        sortOrder: 2,
      },
      {
        teamId: sunday11s.id,
        title: "Sin-Bin / Dissent",
        description: "10-minute FA sin-bin for mouthing off at the ref",
        amountPence: 1000, // £10.00
        sortOrder: 3,
      },
      {
        teamId: sunday11s.id,
        title: "Yellow Card",
        description: "Caution logged by referee",
        amountPence: 500, // £5.00
        sortOrder: 4,
      },
      {
        teamId: sunday11s.id,
        title: "Dirty Boots / Forgot Shinpads",
        description: "Kit inspection failure before warm-up",
        amountPence: 250, // £2.50
        sortOrder: 5,
      },
    ],
  });

  const rosterSeed: Array<{
    displayName: string;
    shirtNumber: number;
    preferredGroup: PositionGroup;
    preferredSlot: string;
    role: SquadRole;
    isTreasurer?: boolean;
    isFineMaster?: boolean;
    memberType?: MemberType;
    feeExemptionType?: FeeExemptionType;
    seasonSubTierId?: string;
    userId?: string;
    email?: string;
    claimCode: string;
  }> = [
    {
      displayName: "Dan Pope",
      shirtNumber: 1,
      preferredGroup: "GK",
      preferredSlot: "GK",
      role: "PLAYER",
      feeExemptionType: "GK_FREE",
      seasonSubTierId: fullTier.id,
      claimCode: "clm_dan_pope_01",
    },
    {
      displayName: "Tom Hughes",
      shirtNumber: 2,
      preferredGroup: "DEF",
      preferredSlot: "RB",
      role: "PLAYER",
      feeExemptionType: "CONCESSION",
      seasonSubTierId: studentTier.id,
      claimCode: "clm_tom_hughes_02",
    },
    {
      displayName: "Luke Maddison",
      shirtNumber: 3,
      preferredGroup: "DEF",
      preferredSlot: "LB",
      role: "PLAYER",
      seasonSubTierId: fullTier.id,
      claimCode: "clm_luke_mad_03",
    },
    {
      displayName: "Sam Carter",
      shirtNumber: 4,
      preferredGroup: "DEF",
      preferredSlot: "LCB",
      role: "TREASURER",
      isTreasurer: true,
      seasonSubTierId: fullTier.id,
      claimCode: "clm_sam_carter_04",
    },
    {
      displayName: "Liam Reid",
      shirtNumber: 5,
      preferredGroup: "DEF",
      preferredSlot: "RCB",
      role: "PLAYER",
      seasonSubTierId: fullTier.id,
      claimCode: "clm_liam_reid_05",
    },
    {
      displayName: "Ben Shaw",
      shirtNumber: 6,
      preferredGroup: "MID",
      preferredSlot: "CDM",
      role: "PLAYER",
      seasonSubTierId: fullTier.id,
      claimCode: "clm_ben_shaw_06",
    },
    {
      displayName: "Owen Price",
      shirtNumber: 7,
      preferredGroup: "FWD",
      preferredSlot: "RW",
      role: "PLAYER",
      seasonSubTierId: fullTier.id,
      claimCode: "clm_owen_price_07",
    },
    {
      displayName: "Jordan Ellis",
      shirtNumber: 8,
      preferredGroup: "MID",
      preferredSlot: "LCM",
      role: "MANAGER",
      isTreasurer: true,
      userId: managerUser.id,
      email: managerUser.email,
      seasonSubTierId: fullTier.id,
      claimCode: "clm_jordan_ellis_08",
    },
    {
      displayName: "Callum Wright",
      shirtNumber: 9,
      preferredGroup: "FWD",
      preferredSlot: "ST",
      role: "FINE_MASTER",
      isFineMaster: true,
      seasonSubTierId: fullTier.id,
      claimCode: "clm_callum_wright_09",
    },
    {
      displayName: "Marcus Bennett",
      shirtNumber: 10,
      preferredGroup: "MID",
      preferredSlot: "RCM",
      role: "PLAYER",
      userId: claimedPlayerUser.id,
      email: claimedPlayerUser.email,
      seasonSubTierId: fullTier.id,
      claimCode: "clm_marcus_bennett_10",
    },
    {
      displayName: "Harvey Cole",
      shirtNumber: 11,
      preferredGroup: "FWD",
      preferredSlot: "LW",
      role: "PLAYER",
      feeExemptionType: "ALL_IN_EXEMPT",
      seasonSubTierId: allInTier.id,
      claimCode: "clm_harvey_cole_11",
    },
    {
      displayName: "Alex Ward",
      shirtNumber: 14,
      preferredGroup: "MID",
      preferredSlot: "CAM",
      role: "PLAYER",
      seasonSubTierId: casualTier.id,
      claimCode: "clm_alex_ward_14",
    },
    {
      displayName: "Toby Marsh",
      shirtNumber: 15,
      preferredGroup: "DEF",
      preferredSlot: "CB",
      role: "PLAYER",
      seasonSubTierId: fullTier.id,
      claimCode: "clm_toby_marsh_15",
    },
    {
      displayName: "Deco Silva (Ringer)",
      shirtNumber: 99,
      preferredGroup: "FWD",
      preferredSlot: "RW",
      role: "PLAYER",
      memberType: "GUEST",
      feeExemptionType: "GUEST_RATE",
      claimCode: "clm_deco_ringer_99",
    },
  ];

  const createdSquad = [];
  for (const p of rosterSeed) {
    const member = await prisma.squadMember.create({
      data: {
        teamId: sunday11s.id,
        userId: p.userId ?? null,
        displayName: p.displayName,
        email: p.email ?? null,
        shirtNumber: p.shirtNumber,
        preferredGroup: p.preferredGroup,
        preferredSlot: p.preferredSlot,
        role: p.role,
        isTreasurer: p.isTreasurer ?? false,
        isFineMaster: p.isFineMaster ?? false,
        memberType: p.memberType ?? "SQUAD",
        feeExemptionType: p.feeExemptionType ?? "STANDARD",
        seasonSubTierId: p.seasonSubTierId ?? null,
        claimCode: p.claimCode,
      },
    });
    createdSquad.push(member);
  }

  // Seed sample integer-pence ledger entries (wallet top-up, season subs, ref expense)
  const jordan = createdSquad.find((m) => m.shirtNumber === 8)!;
  const marcus = createdSquad.find((m) => m.shirtNumber === 10)!;
  const callum = createdSquad.find((m) => m.shirtNumber === 9)!;

  await prisma.ledgerEntry.createMany({
    data: [
      {
        teamId: sunday11s.id,
        squadMemberId: jordan.id,
        seasonId: season11s.id,
        kind: "CHARGE",
        category: "SEASON_SUB",
        status: "POSTED",
        amountPence: 6000,
        title: "2026/27 Full Member Signing-On Sub",
      },
      {
        teamId: sunday11s.id,
        squadMemberId: jordan.id,
        seasonId: season11s.id,
        kind: "PAYMENT",
        category: "WALLET_TOPUP",
        status: "POSTED",
        amountPence: 10000, // £100 paid upfront -> +£40.00 wallet credit remaining!
        paymentProvider: "MANUAL_BANK",
        title: "Season Sub + £40 Match Wallet Top-Up",
      },
      {
        teamId: sunday11s.id,
        squadMemberId: marcus.id,
        seasonId: season11s.id,
        kind: "CHARGE",
        category: "SEASON_SUB",
        status: "POSTED",
        amountPence: 6000,
        title: "2026/27 Full Member Signing-On Sub",
      },
      {
        teamId: sunday11s.id,
        squadMemberId: marcus.id,
        seasonId: season11s.id,
        kind: "PAYMENT",
        category: "PLAYER_PAYMENT",
        status: "POSTED",
        amountPence: 4500, // Owes £15.00
        paymentProvider: "PAYMENT_LINK",
        title: "Part payment via Monzo.me",
      },
      {
        teamId: sunday11s.id,
        squadMemberId: callum.id,
        kind: "CHARGE",
        category: "FINE",
        status: "POSTED",
        amountPence: 500,
        title: "Fine: Late to Meet",
      },
      {
        teamId: sunday11s.id,
        seasonId: season11s.id,
        kind: "EXPENSE",
        category: "EXPENSE_LEAGUE",
        status: "POSTED",
        amountPence: 8500, // £85.00 County FA affiliation
        title: "County FA Affiliation & League Registration Deposit",
      },
    ],
  });

  // Create League Competition + 1 upcoming fixture for context
  const sundayLeague = await prisma.competition.create({
    data: {
      seasonId: season11s.id,
      name: "District Sunday Premier Division",
      type: "LEAGUE",
      externalTeamAlias: "Oakwood Rovers First",
    },
  });

  await prisma.fixture.create({
    data: {
      competitionId: sundayLeague.id,
      opponent: "Red Lion Athletic",
      venueType: "HOME",
      venueName: "Oakwood Recreation Ground, Pitch 1",
      kickoffAt: new Date("2026-12-13T10:30:00Z"),
      rsvpCutoffAt: new Date("2026-12-11T20:00:00Z"),
      status: "SCHEDULED",
      lineupVisibility: "DRAFT",
      durationMins: 90,
    },
  });

  // 2. Secondary 5-a-side Team under the same Club to verify multi-format switching!
  const goals5s = await prisma.team.create({
    data: {
      clubId: club.id,
      name: "Oakwood Wednesday 5s",
      slug: "oakwood-wednesday-5s",
      format: "FIVE_A_SIDE",
      defaultDurationMins: 40,
      primaryKitHex: "#2563eb",
      secondaryKitHex: "#ffffff",
      homeVenue: "Goals Soccer Centre — Pitch 4",
      inviteToken: "oakwood-5s-join",
      matchFeeMode: "PITCH_COST_SPLIT",
      defaultPitchCostPence: 6800, // £68.00 pitch hire split
      pitchSplitRoundUpPence: 50,
      starterFeePence: 1000,
      subPlayedFeePence: 1000,
      unusedSubFeePence: 0,
      concessionFeePence: 800,
      guestFeePence: 1000,
    },
  });

  await prisma.season.create({
    data: {
      teamId: goals5s.id,
      name: "Winter 2026 League",
      isActive: true,
      startDate: new Date("2026-10-01T00:00:00Z"),
    },
  });

  await prisma.squadMember.createMany({
    data: [
      {
        teamId: goals5s.id,
        userId: managerUser.id,
        displayName: "Jordan Ellis",
        email: managerUser.email,
        shirtNumber: 8,
        preferredGroup: "MID",
        preferredSlot: "LM",
        role: "MANAGER",
        isTreasurer: true,
        claimCode: "clm_5s_jordan_08",
      },
      {
        teamId: goals5s.id,
        userId: claimedPlayerUser.id,
        displayName: "Marcus Bennett",
        email: claimedPlayerUser.email,
        shirtNumber: 10,
        preferredGroup: "FWD",
        preferredSlot: "ST",
        role: "PLAYER",
        claimCode: "clm_5s_marcus_10",
      },
      {
        teamId: goals5s.id,
        displayName: "Dan Pope",
        shirtNumber: 1,
        preferredGroup: "GK",
        preferredSlot: "GK",
        role: "PLAYER",
        feeExemptionType: "GK_FREE",
        claimCode: "clm_5s_dan_01",
      },
      {
        teamId: goals5s.id,
        displayName: "Callum Wright",
        shirtNumber: 9,
        preferredGroup: "DEF",
        preferredSlot: "CB",
        role: "FINE_MASTER",
        isFineMaster: true,
        claimCode: "clm_5s_callum_09",
      },
      {
        teamId: goals5s.id,
        displayName: "Owen Price",
        shirtNumber: 7,
        preferredGroup: "MID",
        preferredSlot: "RM",
        role: "PLAYER",
        claimCode: "clm_5s_owen_07",
      },
      {
        teamId: goals5s.id,
        displayName: "Kieran Guest",
        shirtNumber: 22,
        preferredGroup: "FWD",
        preferredSlot: "ST",
        role: "PLAYER",
        memberType: "GUEST",
        feeExemptionType: "GUEST_RATE",
        claimCode: "clm_5s_kieran_22",
      },
    ],
  });

  console.log("Seed complete! Demo login: manager@oakwoodfc.co.uk / password123");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
