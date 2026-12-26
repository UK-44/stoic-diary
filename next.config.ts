import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // 一度開いたページはブラウザ内に 60 秒保持し、タブを行き来しても通信せず即表示する。
    // 保存系の Server Action（revalidatePath）で破棄されるので、自分の編集は必ず反映される。
    staleTimes: { dynamic: 60 },
  },
};

export default nextConfig;
