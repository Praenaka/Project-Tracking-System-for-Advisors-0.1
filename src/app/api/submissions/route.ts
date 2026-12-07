import { NextRequest, NextResponse } from "next/server";
import { SubmissionItem } from "@/lib/types";
import { sendLineToAdvisor } from "@/lib/line";
import {
  getSubmissions,
  createSubmission,
  saveUploadedFile,
  isSupabaseConfigured,
} from "@/lib/storage";

export async function GET() {
  try {
    const items = await getSubmissions();
    return NextResponse.json({
      success: true,
      storage: isSupabaseConfigured() ? "supabase" : "local",
      data: items,
    });
  } catch (error: any) {
    console.error("GET Submissions API Error:", error);
    return NextResponse.json(
      { success: false, message: error.message || "เกิดข้อผิดพลาดในการโหลดข้อมูล" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();

    const projectTitle = (formData.get("projectTitle") as string) || "ไม่ระบุชื่อโครงงาน";
    const groupName = (formData.get("groupName") as string) || "ไม่ระบุชื่อกลุ่ม";
    const department = (formData.get("department") as string) || "ไม่ระบุสาขา";
    const studentName = (formData.get("studentName") as string) || "ไม่ระบุชื่อ";
    const studentId = (formData.get("studentId") as string) || "ไม่ระบุรหัส";
    const lineId = ((formData.get("lineId") as string) || "").trim();
    const lineDisplayName = (formData.get("lineDisplayName") as string) || undefined;
    const linePictureUrl = (formData.get("linePictureUrl") as string) || undefined;
    const file = formData.get("pdfFile") as File | null;

    if (!lineId || !lineId.startsWith("U") || lineId.length <= 20) {
      return NextResponse.json(
        {
          success: false,
          message: "กรุณาเชื่อมต่อบัญชี LINE ก่อนส่งโครงงาน (ไม่พบ LINE User ID ที่ถูกต้อง)",
        },
        { status: 400 }
      );
    }

    if (!file) {
      return NextResponse.json({ success: false, message: "กรุณาแนบไฟล์ PDF" }, { status: 400 });
    }

    const isPdf =
      file.name.toLowerCase().endsWith(".pdf") ||
      file.type === "application/pdf";
    if (!isPdf) {
      return NextResponse.json(
        { success: false, message: "รองรับเฉพาะไฟล์เอกสารนามสกุล .pdf เท่านั้น" },
        { status: 400 }
      );
    }

    // อัปโหลดไฟล์ PDF (ขึ้น Supabase Storage ถาวร หากตั้งค่าไว้)
    const { fileName, fileUrl } = await saveUploadedFile(file);

    const timestamp = Date.now();
    const newSubmission: SubmissionItem = {
      id: `SUB-${timestamp}`,
      projectTitle,
      groupName,
      department,
      studentName,
      studentId,
      lineId,
      lineDisplayName,
      linePictureUrl,
      pdfFileName: fileName,
      pdfFileUrl: fileUrl,
      submittedAt: new Date().toISOString(),
      status: "PENDING",
      notes: [],
    };

    const savedSubmission = await createSubmission(newSubmission);

    // ส่งการแจ้งเตือนไปยัง LINE อาจารย์
    const lineResult = await sendLineToAdvisor({
      projectTitle,
      groupName,
      department,
      studentName,
      studentId,
      lineId,
      lineDisplayName,
      pdfFileName: fileName,
      pdfFileUrl: fileUrl,
    });

    return NextResponse.json({
      success: true,
      message: "บันทึกข้อมูลโครงงานเรียบร้อยแล้ว",
      data: savedSubmission,
      lineResult,
    });
  } catch (error: any) {
    console.error("Submission API Error:", error);
    return NextResponse.json(
      { success: false, message: error.message || "เกิดข้อผิดพลาดในการบันทึกข้อมูล" },
      { status: 500 }
    );
  }
}
