import { NextRequest, NextResponse } from "next/server";
import { NoteItem } from "@/lib/types";
import { sendLineToStudent } from "@/lib/line";
import { getSubmissionById, updateSubmission } from "@/lib/storage";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const noteText = body.noteText || "";
    const newStatus = body.status;

    if (!noteText.trim()) {
      return NextResponse.json(
        { success: false, message: "กรุณาระบุข้อความโน้ต" },
        { status: 400 }
      );
    }

    const submission = await getSubmissionById(id);

    if (!submission) {
      return NextResponse.json(
        { success: false, message: "ไม่พบข้อมูลโครงงานนี้" },
        { status: 404 }
      );
    }

    // ส่งข้อความกลับเข้า LINE ของนักศึกษา
    const lineResult = await sendLineToStudent({
      studentLineId: submission.lineId,
      projectTitle: submission.projectTitle,
      noteText,
      advisorName: "อาจารย์ที่ปรึกษา (Admin)",
    });

    const newNote: NoteItem = {
      id: `NOTE-${Date.now()}`,
      author: "อาจารย์ที่ปรึกษา (Admin)",
      content: noteText,
      sentAt: new Date().toISOString(),
      sentToLineId: submission.lineId,
      deliveryStatus: lineResult.mode === "REAL_LINE" ? "SENT" : "SIMULATED",
    };

    const nextNotes = Array.isArray(submission.notes) ? [newNote, ...submission.notes] : [newNote];
    const updated = await updateSubmission(id, {
      status: newStatus || submission.status,
      notes: nextNotes,
    });

    return NextResponse.json({
      success: true,
      message: "บันทึกและส่งโน้ตกลับไปยัง LINE นักศึกษาเรียบร้อยแล้ว",
      data: updated,
      lineResult,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err.message || "เกิดข้อผิดพลาด" },
      { status: 500 }
    );
  }
}
