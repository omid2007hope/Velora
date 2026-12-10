// SPDX-License-Identifier: LicenseRef-Velora-Proprietary-2.0
/*
 * Copyright (c) 2026 Omid Teimory. All Rights Reserved.
 *
 * PROPRIETARY SOURCE-AVAILABLE SOFTWARE — NOT OPEN SOURCE.
 * Permission to view, clone, or compile this file is granted strictly on the
 * condition precedent of full compliance with the root ./LICENSE file.
 * Copying snippets, modifying, creating derivative works, redistributing,
 * commercial/SaaS use, and AI/ML training (reserved under EU Directive
 * 2019/790 Art. 4(3) and § 42h(6) Austrian UrhG) are strictly prohibited.
 * Removal or alteration of this notice violates 17 U.S.C. § 1202 and § 90d UrhG.
 */

"use client";

import { Dialog, DialogBackdrop, DialogPanel } from "@headlessui/react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDispatch, useSelector } from "react-redux";
import { saveAuthSession } from "@/app/lib/browser-storage";
import GoogleSignIn from "@/app/features/auth/components/GoogleSignIn";
import ResetPasswordPopup from "@/app/features/auth/components/ResetPasswordPopup";
import SellerSignupPopup from "@/app/features/auth/components/SellerSignupPopup";
import { loginStoreOwner } from "@/app/features/auth/services/auth-service";
import { AUTH_VIEW } from "@/app/features/auth/utils/auth-popup-events";
import {
  closeSellerPopup,
  setStoreOwner,
  setUser,
} from "@/app/redux/slice/authSlice";
import { clearUserProfile } from "@/app/redux/slice/UserSlice";
import { setStoreOwnerProfile } from "@/app/redux/slice/StoreOwnerSlice";

export default function LogIntoSellerPanelPopup() {
  const dispatch = useDispatch();
  const open = useSelector((state) => state.auth.sellerPopupOpen);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [openResetPassword, setOpenResetPassword] = useState(false);
  const [openSellerSignup, setOpenSellerSignup] = useState(false);
  const router = useRouter();

  const handleChange = (setter) => (event) => setter(event.target.value);

  function validateLogin() {
    if (!email.trim()) return "Please enter your email";
    if (!password.trim()) return "Please enter your password";
    return null;
  }

  function close() {
    dispatch(closeSellerPopup());
  }

  function switchPopup(setNext) {
    close();
    setTimeout(() => setNext(true), 250);
  }

  function clearStoredCustomerState() {
    dispatch(setUser(null));
    dispatch(clearUserProfile());
  }

  async function handleLogin() {
    const errorMessage = validateLogin();
    if (errorMessage) {
      alert(errorMessage);
      return;
    }

    try {
      const response = await loginStoreOwner({
        email: email.toLowerCase().trim(),
        password: password.trim(),
      });
      const storeOwner = response?.data;

      if (!storeOwner?.fullName || !response?.token) {
        alert("Login failed. Please try again.");
        return;
      }

      clearStoredCustomerState();
      saveAuthSession({
        storeOwner,
        token: response.token,
        refreshToken: response.refreshToken,
      });
      dispatch(setStoreOwner(storeOwner));
      dispatch(setStoreOwnerProfile(storeOwner));
      close();
      router.push("/seller");
    } catch (error) {
      const message =
        error?.response?.data?.error ??
        error?.response?.data ??
        "Incorrect email or password";
      alert(message);
    }
  }

  function handleGoogleLogin(_googleToken) {
    alert(
      "Google sign-in is temporarily unavailable until backend token verification is enabled.",
    );
  }

  return (
    <>
      <SellerSignupPopup
        open={openSellerSignup}
        setOpen={setOpenSellerSignup}
      />

      <ResetPasswordPopup
        open={openResetPassword}
        setOpen={setOpenResetPassword}
        authView={AUTH_VIEW.SELLER}
      />

      <Dialog open={open} onClose={close} className="relative z-50">
        <DialogBackdrop className="fixed inset-0 bg-black/40" />

        <div className="fixed inset-0 flex items-center justify-center p-4">
          <DialogPanel className="w-full max-w-md rounded-xl bg-orange-50 p-8 shadow-2xl">
            <h2 className="text-center text-2xl font-bold text-amber-950">
              Welcome Back, Seller
            </h2>
            <p className="mt-1 text-center text-sm text-amber-700">
              Sign in to manage your Velora store
            </p>

            <div className="mt-6 space-y-4">
              <label htmlFor="login-email" className="sr-only">
                Email address
              </label>
              <input
                type="email"
                placeholder="Store owner email"
                id="login-email"
                autoComplete="email"
                className="w-full rounded-lg border border-amber-950 px-4 py-3 text-amber-900"
                onChange={handleChange(setEmail)}
              />

              <label htmlFor="login-password" className="sr-only">
                Password
              </label>
              <input
                type="password"
                placeholder="Store owner password"
                id="login-password"
                autoComplete="current-password"
                className="w-full rounded-lg border border-amber-950 px-4 py-3 text-amber-900"
                onChange={handleChange(setPassword)}
              />
              <p className="ml-1.5 text-left text-sm text-amber-900">
                Forgot your seller password?
                <span
                  className="ml-1 cursor-pointer font-semibold text-amber-950 underline"
                  onClick={() => switchPopup(setOpenResetPassword)}
                >
                  Reset password
                </span>
              </p>
            </div>

            <button
              onClick={handleLogin}
              className="mt-6 w-full rounded-full bg-amber-950 py-3 text-lg font-semibold text-white hover:bg-amber-900"
            >
              Sign in to Seller Panel
            </button>
            <button
              onClick={close}
              className="mt-4 w-full rounded-full bg-amber-950 py-3 text-lg font-semibold text-white hover:bg-amber-900"
            >
              Back to Store
            </button>

            <GoogleSignIn onLogin={handleGoogleLogin} />

            <p className="mt-4 text-center text-sm text-amber-900">
              Not selling on Velora yet?
              <span
                onClick={() => switchPopup(setOpenSellerSignup)}
                className="cursor-pointer font-semibold text-amber-950 underline"
              >
                Register as a Store owner on Velora
              </span>
            </p>
          </DialogPanel>
        </div>
      </Dialog>
    </>
  );
}
