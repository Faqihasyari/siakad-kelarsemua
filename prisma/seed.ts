import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { PrismaClient, type UserRole } from "@prisma/client";

const prisma = new PrismaClient();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const demoPassword = process.env.SEED_DEMO_PASSWORD || "DemoSekolah2026!";

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error(
    "NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib ada di .env sebelum menjalankan seed."
  );
}

const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

interface EnsureAuthUserInput {
  email: string;
  name: string;
  role: UserRole;
  schoolId: string | null;
}

async function ensureAuthAndProfileUser(input: EnsureAuthUserInput) {
  const { data: listData, error: listError } =
    await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });

  if (listError) {
    throw new Error(`Gagal memeriksa daftar user Supabase: ${listError.message}`);
  }

  const existingAuthUser = listData.users.find(
    (u) => u.email?.toLowerCase() === input.email.toLowerCase()
  );

  let authUserId: string;

  if (existingAuthUser) {
    const { data: updated, error: updateErr } =
      await supabaseAdmin.auth.admin.updateUserById(existingAuthUser.id, {
        password: demoPassword,
        email_confirm: true,
        app_metadata: {
          role: input.role,
          school_id: input.schoolId,
        },
        user_metadata: {
          name: input.name,
        },
      });
    if (updateErr || !updated.user) {
      throw new Error(
        `Gagal memperbarui user ${input.email}: ${updateErr?.message}`
      );
    }
    authUserId = updated.user.id;
  } else {
    const { data: created, error: createErr } =
      await supabaseAdmin.auth.admin.createUser({
        email: input.email,
        password: demoPassword,
        email_confirm: true,
        app_metadata: {
          role: input.role,
          school_id: input.schoolId,
        },
        user_metadata: {
          name: input.name,
        },
      });
    if (createErr || !created.user) {
      throw new Error(
        `Gagal membuat user ${input.email}: ${createErr?.message}`
      );
    }
    authUserId = created.user.id;
  }

  return prisma.user.upsert({
    where: { email: input.email },
    update: {
      authUserId,
      name: input.name,
      role: input.role,
      schoolId: input.schoolId,
      isActive: true,
    },
    create: {
      authUserId,
      name: input.name,
      email: input.email,
      role: input.role,
      schoolId: input.schoolId,
      isActive: true,
    },
  });
}

async function main() {
  console.log("Memulai seed data demo SaaS Manajemen Sekolah...");

  // 1. Akun Super Admin lintas tenant (school_id = NULL)
  const superAdmin = await ensureAuthAndProfileUser({
    email: "superadmin@sekolah-demo.id",
    name: "Super Admin Platform",
    role: "super_admin",
    schoolId: null,
  });

  // 2. Sekolah Demo Utama (trial, seluruh flag false sesuai DATABASE.md bagian 8)
  const school1 = await prisma.school.upsert({
    where: { slug: "smp-harapan-demo" },
    update: {
      name: "SMP Harapan Nusantara (Demo)",
      subscriptionStatus: "trial",
      maxStudents: 500,
    },
    create: {
      name: "SMP Harapan Nusantara (Demo)",
      slug: "smp-harapan-demo",
      address: "Jl. Pendidikan No. 10, Jakarta Selatan",
      phone: "0215550100",
      subscriptionStatus: "trial",
      maxStudents: 500,
      featureFlags: {
        whatsapp_notification: false,
        online_payment_gateway: false,
        tahfidz_module: false,
        ppdb_online: false,
      },
    },
  });

  // 3. Akun setiap peran untuk Sekolah Demo Utama
  await ensureAuthAndProfileUser({
    email: "tu@smp-harapan.demo.id",
    name: "Staf Tata Usaha (Demo)",
    role: "school_admin",
    schoolId: school1.id,
  });

  await ensureAuthAndProfileUser({
    email: "bendahara@smp-harapan.demo.id",
    name: "Bendahara Sekolah (Demo)",
    role: "treasurer",
    schoolId: school1.id,
  });

  const teacher7A = await ensureAuthAndProfileUser({
    email: "guru7a@smp-harapan.demo.id",
    name: "Wali Kelas 7A (Demo)",
    role: "teacher",
    schoolId: school1.id,
  });

  // 4. Tahun Ajaran Aktif (2026/2027)
  const academicYear = await prisma.academicYear.upsert({
    where: {
      schoolId_name: {
        schoolId: school1.id,
        name: "2026/2027",
      },
    },
    update: { isActive: true },
    create: {
      schoolId: school1.id,
      name: "2026/2027",
      isActive: true,
    },
  });

  // 5. Dua Kelas (7A dengan wali kelas guru7a, dan 7B)
  const class7A = await prisma.class.upsert({
    where: {
      schoolId_academicYearId_name: {
        schoolId: school1.id,
        academicYearId: academicYear.id,
        name: "7A",
      },
    },
    update: { homeroomTeacherId: teacher7A.id },
    create: {
      schoolId: school1.id,
      academicYearId: academicYear.id,
      name: "7A",
      homeroomTeacherId: teacher7A.id,
    },
  });

  const class7B = await prisma.class.upsert({
    where: {
      schoolId_academicYearId_name: {
        schoolId: school1.id,
        academicYearId: academicYear.id,
        name: "7B",
      },
    },
    update: {},
    create: {
      schoolId: school1.id,
      academicYearId: academicYear.id,
      name: "7B",
    },
  });

  // 6. Tiga Mata Pelajaran (DATABASE.md 8)
  const subjectList = [
    { name: "Matematika", code: "MTK" },
    { name: "Bahasa Indonesia", code: "BIN" },
    { name: "Ilmu Pengetahuan Alam", code: "IPA" },
  ];

  for (const subj of subjectList) {
    await prisma.subject.upsert({
      where: {
        schoolId_name: { schoolId: school1.id, name: subj.name },
      },
      update: { code: subj.code },
      create: {
        schoolId: school1.id,
        name: subj.name,
        code: subj.code,
      },
    });
  }

  // 7. Data Siswa Dummy (termasuk parent_wa_number ternormalisasi 62... & 1 tanpa WA)
  const studentsSeed = [
    {
      nis: "20260701",
      fullName: "Ahmad Fauzi",
      parentName: "Bpk. Hendra Kusuma",
      parentWaNumber: "6281234567801",
      classId: class7A.id,
    },
    {
      nis: "20260702",
      fullName: "Budi Santoso",
      parentName: "Ibu Suryani",
      parentWaNumber: "6281398765432",
      classId: class7A.id,
    },
    {
      nis: "20260703",
      fullName: "Citra Lestari",
      parentName: "Bpk. Widodo",
      parentWaNumber: "6285611223344",
      classId: class7A.id,
    },
    {
      nis: "20260704",
      fullName: "Dewi Kartika",
      parentName: "Ibu Ratna Sari",
      parentWaNumber: null,
      classId: class7B.id,
    },
    {
      nis: "20260705",
      fullName: "Eko Prasetyo",
      parentName: "Bpk. Agus Salim",
      parentWaNumber: "6281777889900",
      classId: class7B.id,
    },
  ];

  const createdStudents = [];
  for (const st of studentsSeed) {
    const student = await prisma.student.upsert({
      where: {
        schoolId_nis: { schoolId: school1.id, nis: st.nis },
      },
      update: {
        fullName: st.fullName,
        parentName: st.parentName,
        parentWaNumber: st.parentWaNumber,
        classId: st.classId,
      },
      create: {
        schoolId: school1.id,
        classId: st.classId,
        nis: st.nis,
        fullName: st.fullName,
        parentName: st.parentName,
        parentWaNumber: st.parentWaNumber,
        status: "active",
      },
    });
    createdStudents.push(student);
  }

  // 8. Jenis Biaya & Contoh Tagihan awal untuk demo bendahara
  const sppFee = await prisma.feeType.upsert({
    where: {
      schoolId_name: { schoolId: school1.id, name: "SPP Bulanan" },
    },
    update: { defaultAmount: 500000 },
    create: {
      schoolId: school1.id,
      name: "SPP Bulanan",
      defaultAmount: 500000,
      billingCycle: "monthly",
    },
  });

  const periodMonth = new Date("2026-12-01T00:00:00.000Z");
  for (let idx = 0; idx < 3; idx++) {
    const st = createdStudents[idx];
    const invoiceNumber = `INV-202612-00${idx + 1}`;
    await prisma.invoice.upsert({
      where: {
        schoolId_invoiceNumber: {
          schoolId: school1.id,
          invoiceNumber,
        },
      },
      update: {},
      create: {
        schoolId: school1.id,
        studentId: st.id,
        feeTypeId: sppFee.id,
        invoiceNumber,
        periodMonth,
        amount: 500000,
        paidAmount: idx === 1 ? 250000 : idx === 2 ? 500000 : 0,
        dueDate: new Date("2026-12-10T00:00:00.000Z"),
        status: idx === 1 ? "partial" : idx === 2 ? "paid" : "unpaid",
      },
    });
  }

  // 9. Sekolah Kedua (untuk uji isolasi lintas-tenant sesuai DATABASE.md 8)
  const school2 = await prisma.school.upsert({
    where: { slug: "sd-tunas-isolasi" },
    update: {
      name: "SD Tunas Mandiri (Tenant Uji Isolasi)",
    },
    create: {
      name: "SD Tunas Mandiri (Tenant Uji Isolasi)",
      slug: "sd-tunas-isolasi",
      subscriptionStatus: "active",
      maxStudents: 300,
    },
  });

  await ensureAuthAndProfileUser({
    email: "tu@sd-tunas.demo.id",
    name: "Admin TU Tenant 2 (Demo)",
    role: "school_admin",
    schoolId: school2.id,
  });

  // 10. Catat seed awal di audit_logs oleh super_admin
  const existingAudit = await prisma.auditLog.findFirst({
    where: {
      actorUserId: superAdmin.id,
      action: "SEED_DEMO_DATA",
    },
  });
  if (!existingAudit) {
    await prisma.auditLog.create({
      data: {
        schoolId: school1.id,
        actorUserId: superAdmin.id,
        action: "SEED_DEMO_DATA",
        entity: "schools",
        entityId: school1.id,
        metadata: { note: "Inisialisasi tenant demo dan tenant uji isolasi" },
      },
    });
  }

  console.log("Seed selesai!");
  console.log("Sekolah 1:", school1.name, "| Sekolah 2:", school2.name);
}

main()
  .catch((err) => {
    console.error("Seed gagal:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
