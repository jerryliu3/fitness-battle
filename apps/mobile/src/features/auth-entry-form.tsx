import { useMemo, type ReactNode } from "react";
import { Pressable, TextInput, View } from "react-native";
import { useFocusStyles, FocusButton } from "../ui/focus";
import { AppText } from "../ui/section";
import { useThemeColors } from "../theme";
import { LegalLinks } from "./legal-links";
import { SocialAuthButtons } from "./social-auth-buttons";

export interface AuthEntryFormProps {
  scale?: number;
  socialEnabled: boolean;
  emailExpanded: boolean;
  email: string;
  password: string;
  busy?: boolean;
  fieldsEditable?: boolean;
  submitLabel?: string;
  submitDisabled?: boolean;
  error?: string | null;
  notice?: string | null;
  passwordAutoComplete?: "password" | "new-password";
  showEmailBackButton?: boolean;
  socialFooter?: ReactNode;
  emailBackControl?: ReactNode;
  onChangeEmail: (value: string) => void;
  onChangePassword: (value: string) => void;
  onApple: () => void;
  onGoogle: () => void;
  onExpandEmail: () => void;
  onBackFromEmail?: () => void;
  onSubmitEmail: () => void;
}

/** Shared Apple / Google / Email auth form used by Sign-In and Onboarding Screen 5. */
export function AuthEntryForm({
  scale = 1,
  socialEnabled,
  emailExpanded,
  email,
  password,
  busy = false,
  fieldsEditable = true,
  submitLabel = "Continue",
  submitDisabled = false,
  error = null,
  notice = null,
  passwordAutoComplete = "password",
  showEmailBackButton = false,
  socialFooter,
  emailBackControl,
  onChangeEmail,
  onChangePassword,
  onApple,
  onGoogle,
  onExpandEmail,
  onBackFromEmail,
  onSubmitEmail,
}: AuthEntryFormProps) {
  const c = useThemeColors();
  const f = useFocusStyles();
  const inputStyle = useMemo(
    () => (scale !== 1 ? { ...f.input, minHeight: 0, height: 46 * scale, paddingVertical: 8 * scale } : f.input),
    [f.input, scale],
  );

  if (socialEnabled && !emailExpanded) {
    return (
      <View style={{ gap: 12 * scale }}>
        <SocialAuthButtons
          scale={scale}
          busy={busy}
          onApple={onApple}
          onGoogle={onGoogle}
          onEmail={onExpandEmail}
        />
        {socialFooter ? (
          socialFooter
        ) : (
          <>
            {error ? (
              <AppText role="body" accessibilityRole="alert" style={{ color: c.statusError }}>
                {error}
              </AppText>
            ) : notice ? (
              <AppText role="caption" secondary>
                {notice}
              </AppText>
            ) : null}
            <LegalLinks consent />
          </>
        )}
      </View>
    );
  }

  return (
    <View style={{ gap: 10 * scale }}>
      <TextInput
        style={inputStyle}
        maxFontSizeMultiplier={1.2}
        placeholderTextColor={c.muted}
        value={email}
        onChangeText={onChangeEmail}
        accessibilityLabel="Email"
        placeholder="Email"
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        editable={!busy && fieldsEditable}
      />
      <TextInput
        style={inputStyle}
        maxFontSizeMultiplier={1.2}
        placeholderTextColor={c.muted}
        value={password}
        onChangeText={onChangePassword}
        accessibilityLabel="Password"
        placeholder="Password"
        secureTextEntry
        autoCapitalize="none"
        autoComplete={passwordAutoComplete}
        editable={!busy && fieldsEditable}
        onSubmitEditing={() => {
          if (!busy && !submitDisabled && email.trim() && password.length > 0) onSubmitEmail();
        }}
      />
      {(error || notice) && (
        <AppText role="caption" accessibilityRole={error ? "alert" : "text"} numberOfLines={2} adjustsFontSizeToFit style={error ? { color: c.statusError } : undefined}>
          {error ?? notice}
        </AppText>
      )}
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        {emailBackControl}
        <View style={{ flex: 1 }}>
          <FocusButton
            fit={scale !== 1}
            label={submitLabel}
            disabled={busy || submitDisabled}
            onPress={onSubmitEmail}
          />
        </View>
      </View>
      {showEmailBackButton && onBackFromEmail ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          disabled={busy}
          onPress={onBackFromEmail}
          style={{ minHeight: 40, paddingVertical: 6, alignItems: "center", justifyContent: "center" }}
        >
          <AppText role="body" secondary>Back</AppText>
        </Pressable>
      ) : null}
      <LegalLinks consent />
    </View>
  );
}
