import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { SignInModal } from "./SignInModal";

export function AuthRequired() {
  const [showSignIn, setShowSignIn] = useState(false);

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="text-center">
        <h1 className="mb-4 font-bold text-2xl">로그인이 필요합니다</h1>
        <p className="mb-6 text-base-content/70">
          로그인하면 내 후기와 프로필을 볼 수 있어요.
        </p>
        <div className="flex justify-center gap-2">
          <button
            className="btn btn-primary"
            onClick={() => setShowSignIn(true)}
            type="button"
          >
            로그인
          </button>
          <Link className="btn btn-ghost" to="/">
            홈으로 가기
          </Link>
        </div>
      </div>
      <SignInModal isOpen={showSignIn} onClose={() => setShowSignIn(false)} />
    </div>
  );
}
