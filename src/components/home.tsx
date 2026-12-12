import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ArrowRight, AlertCircle, Loader2, WifiOff, Mail, ArrowLeft, CheckCircle } from "lucide-react";
import { authAPI, settingsAPI } from "@/lib/api";

function Home() {
  const navigate = useNavigate();
  const { login, isAuthenticated, isLoading, backendAvailable } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [portalName, setPortalName] = useState("Company Portal");
  const [logoUrl, setLogoUrl] = useState<string>("/logo.png");
  const [adminEmail, setAdminEmail] = useState("admin@company.com");
  const [loginHeroTitle, setLoginHeroTitle] = useState("Everything the depots run on, in one place.");
  const [loginHeroSubtitle, setLoginHeroSubtitle] = useState("Sign in to reach fleet, ERP, and support tools across all Darling Romery sites.");

  const [isForgotPasswordOpen, setIsForgotPasswordOpen] = useState(false);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState("");
  const [forgotPasswordSubmitting, setForgotPasswordSubmitting] = useState(false);
  const [forgotPasswordSent, setForgotPasswordSent] = useState(false);
  const [forgotPasswordError, setForgotPasswordError] = useState("");

  useEffect(() => {
    const currentTitle = document.title;
    if (currentTitle && currentTitle !== "Vite + React + TS" && currentTitle !== "Vite App") {
      setPortalName(currentTitle);
    }
  }, []);

  useEffect(() => {
    const loadSettings = async () => {
      try {
        const result = await settingsAPI.getAll();
        if (result.success && result.data) {
          if (result.data.logo_url) setLogoUrl(result.data.logo_url);
          if (result.data.site_name) setPortalName(result.data.site_name);
          if (result.data.admin_email) setAdminEmail(result.data.admin_email);
          if (result.data.login_hero_title) setLoginHeroTitle(result.data.login_hero_title);
          if (result.data.login_hero_subtitle) setLoginHeroSubtitle(result.data.login_hero_subtitle);
        }
      } catch {
        // Use defaults if settings are unavailable.
      }
    };
    loadSettings();
  }, []);

  React.useEffect(() => {
    if (isAuthenticated && !isLoading) {
      navigate("/dashboard");
    }
  }, [isAuthenticated, isLoading, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const success = await login(email, password, rememberMe);
      if (success) {
        navigate("/dashboard");
      } else {
        setError("Invalid email or password. Please try again.");
      }
    } catch {
      setError("An error occurred. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotPasswordError("");
    setForgotPasswordSubmitting(true);

    try {
      const result = await authAPI.forgotPassword(forgotPasswordEmail);
      if (result.success) {
        setForgotPasswordSent(true);
      } else {
        setForgotPasswordError(result.message || "Failed to send reset email. Please try again.");
      }
    } catch {
      setForgotPasswordError("An error occurred. Please try again.");
    } finally {
      setForgotPasswordSubmitting(false);
    }
  };

  const closeForgotPasswordDialog = () => {
    setIsForgotPasswordOpen(false);
    setForgotPasswordEmail("");
    setForgotPasswordError("");
    setForgotPasswordSent(false);
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground antialiased">
      <main className="login-workspace flex min-h-[100dvh] items-center justify-center px-4 py-8">
        <section aria-labelledby="sign-in-title" className="w-full max-w-[400px] rounded-xl border bg-card p-6 shadow-sm sm:p-8" style={{ borderColor: "var(--login-card-border, hsl(var(--border)))" }}>
          <div className="mb-7 flex items-center gap-3">
            <img src={logoUrl} alt="" className="h-12 max-w-[140px] object-contain" />
            <span className="text-lg font-semibold leading-tight">{portalName}</span>
          </div>
          <h1 id="sign-in-title" className="mb-2 text-xl font-semibold">Sign in to your account</h1>
          <p className="mb-6 text-sm text-muted-foreground">{loginHeroSubtitle}</p>
            {!backendAvailable && (
              <Alert variant="destructive" className="mb-5">
                <WifiOff className="h-4 w-4" />
                <AlertDescription>
                  <strong>Backend server is not reachable.</strong> Login requires a running backend.
                  Please try again shortly or contact IT support.
                </AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleSubmit}>
              {error && (
                <Alert variant="destructive" className="mb-5">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="mb-5">
                <Label htmlFor="email" className="mb-2 block text-xs font-semibold tracking-[0.02em] text-foreground">
                  Email
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@darlingromery.co.za"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={isSubmitting}
                  autoComplete="username"
                  className="h-auto rounded bg-card px-3.5 py-3 text-base sm:text-sm text-foreground shadow-none placeholder:text-muted-foreground focus-visible:ring-primary"
                  style={{ borderColor: "var(--login-card-border, hsl(var(--border)))" }}
                />
              </div>

              <div className="mb-5">
                <Label htmlFor="password" className="mb-2 block text-xs font-semibold tracking-[0.02em] text-foreground">
                  Password
                </Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="********"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={isSubmitting}
                  autoComplete="current-password"
                  className="h-auto rounded bg-card px-3.5 py-3 text-base sm:text-sm text-foreground shadow-none placeholder:text-muted-foreground focus-visible:ring-primary"
                  style={{ borderColor: "var(--login-card-border, hsl(var(--border)))" }}
                />
              </div>

              <div className="mb-[26px] flex items-center justify-between text-[13px]">
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="rememberMe"
                    checked={rememberMe}
                    onCheckedChange={(checked) => setRememberMe(!!checked)}
                    disabled={isSubmitting}
                    className="h-4 w-4 rounded-sm data-[state=checked]:border-primary data-[state=checked]:bg-primary"
                  />
                  <Label
                    htmlFor="rememberMe"
                    className="cursor-pointer text-[13px] font-normal text-muted-foreground"
                  >
                    Remember me
                  </Label>
                </div>
                <Button
                  type="button"
                  variant="link"
                  className="h-auto px-0 text-[13px] font-medium text-primary hover:text-primary"
                  onClick={() => setIsForgotPasswordOpen(true)}
                >
                  Forgot password?
                </Button>
              </div>

              <Button
                type="submit"
                className="h-auto w-full rounded p-[13px] text-sm font-semibold tracking-[0.01em] text-primary-foreground hover:opacity-95"
                style={{
                  background: "var(--login-button-bg-1, hsl(var(--primary)))",
                }}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    Sign in
                  </>
                )}
              </Button>
            </form>

            <p className="mt-9 text-center text-[12.5px] text-muted-foreground">
              Trouble signing in?{" "}
              <a className="font-medium text-primary hover:underline" href={`mailto:${adminEmail}`}>
                Contact IT support
              </a>
            </p>
        </section>
      </main>

      <Dialog open={isForgotPasswordOpen} onOpenChange={closeForgotPasswordDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5" />
              Reset Password
            </DialogTitle>
            <DialogDescription>
              {forgotPasswordSent
                ? "Check your email for password reset instructions."
                : "Enter your email address and we'll send you a link to reset your password."
              }
            </DialogDescription>
          </DialogHeader>

          {forgotPasswordSent ? (
            <div className="py-6 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-success/15">
                <CheckCircle className="h-6 w-6 text-success" />
              </div>
              <p className="mb-4 text-sm text-muted-foreground">
                If an account exists with <strong>{forgotPasswordEmail}</strong>, you will receive a password reset email shortly.
              </p>
              <Button onClick={closeForgotPasswordDialog} className="w-full">
                Back to Login
              </Button>
            </div>
          ) : (
            <form onSubmit={handleForgotPassword}>
              <div className="space-y-4 py-4">
                {forgotPasswordError && (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription>{forgotPasswordError}</AlertDescription>
                  </Alert>
                )}

                <div className="space-y-2">
                  <Label htmlFor="forgotEmail">Email Address</Label>
                  <Input
                    id="forgotEmail"
                    type="email"
                    placeholder="you@darlingromery.co.za"
                    value={forgotPasswordEmail}
                    onChange={(e) => setForgotPasswordEmail(e.target.value)}
                    required
                    disabled={forgotPasswordSubmitting}
                  />
                </div>
              </div>

              <DialogFooter className="flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  onClick={closeForgotPasswordDialog}
                  disabled={forgotPasswordSubmitting}
                  className="w-full sm:w-auto"
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back
                </Button>
                <Button
                  type="submit"
                  disabled={forgotPasswordSubmitting || !forgotPasswordEmail}
                  className="w-full text-primary-foreground hover:opacity-95 sm:w-auto"
                  style={{
                    background: "var(--login-button-bg-1, hsl(var(--primary)))",
                  }}
                >
                  {forgotPasswordSubmitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Sending...
                    </>
                  ) : (
                    <>
                      <Mail className="mr-2 h-4 w-4" />
                      Send Reset Link
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default Home;
