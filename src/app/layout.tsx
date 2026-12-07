import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";
import truLogo from "./tru-logo.jpg";

export const metadata: Metadata = {
  title: "ระบบติดตามโครงงานสำหรับอาจารย์ที่ปรึกษา มหาวิทยาลัยธนบุรี (TRU)",
  description: "ระบบติดตามและตรวจความคืบหน้าโครงงาน มหาวิทยาลัยธนบุรี ผ่าน LINE Messaging API",
  icons: {
    icon: truLogo.src,
    apple: truLogo.src,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className="h-full antialiased">
      <head>
        <Script
          src="https://static.line-scdn.net/liff/edge/2/sdk.js"
          strategy="beforeInteractive"
        />
      </head>
      <body className="min-h-full flex flex-col font-sans bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
