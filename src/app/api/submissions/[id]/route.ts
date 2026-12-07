import { NextRequest, NextResponse } from "next/server";
import { ProjectStatus } from "@/lib/types";
import { sendLineToStudent } from "@/lib/line";
import {
  getSubmissionById,
  updateSubmission,
  deleteSubmission,
} from "@/lib/storage";

// อัปเดตสถานะโครงการ (PATCH)
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { status, noteText } = body as { status?: ProjectStatus; noteText?: string };

    const submission = await getSubmissionById(id);

    if (!submission) {
      return NextResponse.json(
        { success: false, message: "ไม่พบข้อมูลโครงงานนี้" },
        { status: 404 }
      );
    }

    const nextNotes = Array.isArray(submission.notes) ? [...submission.notes] : [];

    // ถ้ามีการแนบโน้ตมาพร้อมการเปลี่ยนสถานะ
    if (noteText && noteText.trim()) {
      const lineResult = await sendLineToStudent({
        studentLineId: submission.lineId,
        projectTitle: submission.projectTitle,
        noteText: noteText.trim(),
        advisorName: "อาจารย์ที่ปรึกษา (Admin)",
      });

      const newNote = {
        id: `NOTE-${Date.now()}`,
        author: "อาจารย์ที่ปรึกษา (Admin)",
        content: noteText.trim(),
        sentAt: new Date().toISOString(),
        sentToLineId: submission.lineId,
        deliveryStatus: (lineResult.mode === "REAL_LINE" ? "SENT" : "SIMULATED") as "SENT" | "SIMULATED",
      };

      nextNotes.unshift(newNote);
    }

    const updated = await updateSubmission(id, {
      status: status || submission.status,
      notes: nextNotes,
    });

    return NextResponse.json({
      success: true,
      message: `อัปเดตสถานะโครงงานเป็น "${status || submission.status}" เรียบร้อยแล้ว`,
      data: updated,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err.message || "เกิดข้อผิดพลาด" },
      { status: 500 }
    );
  }
}

// ลบรายการโครงงาน (DELETE)
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const removedItem = await deleteSubmission(id);

    if (!removedItem) {
      return NextResponse.json(
        { success: false, message: "ไม่พบข้อมูลโครงงานที่ต้องการลบ" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `ลบโครงงาน "${removedItem.projectTitle}" เรียบร้อยแล้ว`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err.message || "เกิดข้อผิดพลาดในการลบ" },
      { status: 500 }
    );
  }
}
