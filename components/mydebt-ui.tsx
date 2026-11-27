import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { useFocusEffect, useRouter, useSegments } from "expo-router";
import { setStatusBarStyle } from "expo-status-bar";
import React, { ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  findNodeHandle,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  ScrollViewProps,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextProps,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, fonts, radius, Tone, toneColors } from "../constants/mydebt";

type IconName = keyof typeof Ionicons.glyphMap;

/* ---------- Text ---------- */

type TProps = TextProps & { mono?: boolean; serif?: boolean };

function fontFamilyFor(weight: TextStyle["fontWeight"], serif: boolean) {
  const numeric =
    typeof weight === "number"
      ? weight
      : Number.parseInt(String(weight ?? "400"), 10) || 400;
  if (serif) {
    if (numeric >= 700) return fonts.serifBold;
    if (numeric >= 600) return fonts.serifSemiBold;
    return fonts.serifRegular;
  }
  if (numeric >= 800) return fonts.sansExtraBold;
  if (numeric >= 700) return fonts.sansBold;
  if (numeric >= 600) return fonts.sansSemiBold;
  if (numeric >= 500) return fonts.sansMedium;
  return fonts.sansRegular;
}

/** Shared text component. Use `serif` for headings and `mono` for numbers. */
export function T({ mono, serif, style, ...rest }: TProps) {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const family = fontFamilyFor(flat.fontWeight ?? (mono ? "600" : undefined), Boolean(serif));
  const { fontWeight: _weight, fontFamily: _family, ...textStyle } = flat;
  return (
    <Text
      {...rest}
      style={[{ color: colors.ink, fontFamily: family }, textStyle]}
    />
  );
}

export function Eyebrow({ children, style }: TextProps) {
  return (
    <T mono style={[s.eyebrow, style]}>
      {children}
    </T>
  );
}

export function SectionTitle({
  children,
  first,
}: {
  children: ReactNode;
  first?: boolean;
}) {
  return (
    <T serif style={[s.sectionTitle, first && { marginTop: 4 }]}>
      {children}
    </T>
  );
}

/* ---------- Status bar helper (light icons on dark hero areas) ---------- */

export function useLightStatusBar() {
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("light");
      return () => setStatusBarStyle("dark");
    }, []),
  );
}

/* ---------- Screen scaffolding ---------- */

/**
 * Fixed glass header. It sits above the scroll content, so content can pass
 * underneath while remaining visible through the blur.
 */
export function AppBar({
  title,
  back = true,
  right,
}: {
  title: string;
  back?: boolean;
  right?: ReactNode;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.appbar, { paddingTop: insets.top + 10 }]}>
      <View style={s.appbarRow}>
        <View style={s.appbarBlurClip} pointerEvents="none">
          <BlurView
            intensity={55}
            tint="light"
            blurMethod="dimezisBlurView"
            style={StyleSheet.absoluteFill}
          />
        </View>
        {back ? (
          <Pressable
            style={s.squareBtn}
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/home")
            }
          >
            <Ionicons name="chevron-back" size={18} color={colors.ink} />
          </Pressable>
        ) : (
          <View style={{ width: 36 }} />
        )}
        <T serif style={s.appbarTitle} numberOfLines={1}>
          {title}
        </T>
        {right ? <View>{right}</View> : <View style={{ width: 36 }} />}
      </View>
    </View>
  );
}

export function IconButton({
  name,
  onPress,
  dot,
}: {
  name: IconName;
  onPress?: () => void;
  dot?: boolean;
}) {
  return (
    <Pressable style={s.squareBtn} onPress={onPress}>
      <Ionicons name={name} size={17} color={colors.ink} />
      {dot && <View style={s.dotBadge} />}
    </Pressable>
  );
}

/**
 * Standard page scaffold:
 * - fixed glass AppBar;
 * - keyboard-aware scrollable content;
 * - extra bottom padding on tab screens so the floating tab bar does not hide content.
 */
export function AppScreen({
  title,
  back = true,
  right,
  children,
  footer,
}: {
  title: string;
  back?: boolean;
  right?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const inTabs =
    segments[0] === "(tabs)" ||
    ["home", "debts", "calculator", "reports", "settings"].includes(
      segments[segments.length - 1] ?? ""
    );
  return (
    <View style={s.screen}>
      <KeyboardAwareScrollView
        contentContainerStyle={[
          s.inner,
          {
            paddingTop: insets.top + 84,
            paddingBottom: inTabs ? 120 : 40,
          },
        ]}
      >
        {children}
      </KeyboardAwareScrollView>
      <View pointerEvents="box-none" style={s.appbarOverlay}>
        <AppBar title={title} back={back} right={right} />
      </View>
      {footer}
    </View>
  );
}

const ScrollToInputContext =
  React.createContext<((input: unknown) => void) | null>(null);

/** ScrollView that scrolls the focused input above the on-screen keyboard. */
export function KeyboardAwareScrollView({
  children,
  style,
  contentContainerStyle,
  ...rest
}: ScrollViewProps & { children: ReactNode }) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollToInput = useCallback((input: unknown) => {
    const handle = findNodeHandle(input as React.Component);
    if (!handle) return;

    setTimeout(() => {
      const responder = (
        scrollRef.current as unknown as {
          getScrollResponder?: () => {
            scrollResponderScrollNativeHandleToKeyboard?: (
              node: number,
              offset?: number,
              preventNegative?: boolean
            ) => void;
          };
        } | null
      )?.getScrollResponder?.();
      responder?.scrollResponderScrollNativeHandleToKeyboard?.(handle, 120, true);
    }, 280);
  }, []);

  return (
    <KeyboardAvoidingView
      style={[{ flex: 1 }, style]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollToInputContext.Provider value={scrollToInput}>
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={contentContainerStyle}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          {...rest}
        >
          {children}
        </ScrollView>
      </ScrollToInputContext.Provider>
    </KeyboardAvoidingView>
  );
}

export function AuthHero({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  const insets = useSafeAreaInsets();
  useLightStatusBar();
  return (
    <View
      style={[
        s.authHero,
        { height: 235 + insets.top, paddingTop: insets.top + 20 },
      ]}
    >
      <View style={s.authBrandRow}>
        <View style={s.authLogoWrap}>
          <Image
            source={require("../assets/images/mydebt-profile.png")}
            style={s.authLogo}
            resizeMode="cover"
          />
        </View>
        <View>
          <T serif style={s.authBrand}>MyDebt</T>
          <T style={s.authTagline}>Personal debt management</T>
        </View>
      </View>
      <View style={s.authTitles}>
        <T
          serif
          style={{
            fontSize: 22,
            fontWeight: "600",
            color: colors.white,
            textAlign: "center",
          }}
        >
          {title}
        </T>
        <T
          style={{
            fontSize: 12,
            color: "rgba(255,255,255,0.7)",
            marginTop: 4,
            textAlign: "center",
          }}
        >
          {subtitle}
        </T>
      </View>
    </View>
  );
}

/* ---------- Cards & lists ---------- */

/** Base white surface used by cards and panels. */
export function Card({
  children,
  style,
  ledger,
  onPress,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  ledger?: boolean;
  onPress?: () => void;
}) {
  const content = (
    <>
      {ledger && (
        <View pointerEvents="none" style={s.ledger}>
          <View style={s.ledgerInner} />
        </View>
      )}
      {children}
    </>
  );
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={[s.card, style]}>
        {content}
      </Pressable>
    );
  }
  return <View style={[s.card, style]}>{content}</View>;
}

/** A card whose children are rows separated by thin lines. */
/**
 * Card whose children are rows separated by thin lines.
 * `pad` controls each row's vertical padding; `style` can tweak the outer card.
 */
export function ListCard({
  children,
  pad = 13,
  style,
}: {
  children: ReactNode;
  pad?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const items = React.Children.toArray(children);
  return (
    <Card ledger style={style}>
      {items.map((child, i) => (
        <View
          key={i}
          style={[
            { paddingVertical: pad },
            i < items.length - 1 && s.rowBorder,
          ]}
        >
          {child}
        </View>
      ))}
    </Card>
  );
}

/** One row inside a ListCard. Becomes pressable when `onPress` is provided. */
export function Row({
  children,
  onPress,
  style,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={[s.row, style]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[s.row, style]}>{children}</View>;
}

export function Chevron() {
  return <Ionicons name="chevron-forward" size={16} color={colors.muted} />;
}

/** Shared debt-type icon (PTPTN graduation cap / BNPL shopping bag). */
export function DebtIcon({
  debtType,
  size = 40,
}: {
  debtType: string;
  size?: number;
}) {
  const isPtptn = debtType === "PTPTN";
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: isPtptn ? colors.lime : colors.lavender,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons
        name={isPtptn ? "school-outline" : "bag-handle-outline"}
        size={Math.round(size * 0.45)}
        color={colors.ink}
      />
    </View>
  );
}

export function DebtTypePill({ debtType }: { debtType: string }) {
  const isPtptn = debtType === "PTPTN";
  return (
    <View
      style={{
        alignSelf: "flex-start",
        backgroundColor: isPtptn ? colors.lime : colors.lavender,
        borderRadius: 999,
        paddingHorizontal: 7,
        paddingVertical: 2,
      }}
    >
      <T style={{ fontSize: 8, fontWeight: "800", color: colors.ink }}>
        {isPtptn ? "PTPTN" : "BNPL"}
      </T>
    </View>
  );
}

export function Avatar({
  size: requestedSize,
  small,
}: {
  size?: number;
  small?: boolean;
}) {
  const size = requestedSize ?? (small ? 40 : 56);
  return (
    <Image
      source={require("../assets/images/mydebt-profile.png")}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.forest,
        borderWidth: 2,
        borderColor: colors.white,
      }}
      resizeMode="cover"
    />
  );
}

export function IconBox({
  name,
  tone = "forest",
  size = 38,
}: {
  name: IconName;
  tone?: Tone;
  size?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius.base,
        backgroundColor: toneColors[tone].bg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name={name} size={17} color={toneColors[tone].fg} />
    </View>
  );
}

export function ProgressBar({
  pct,
  tone = "forest",
}: {
  pct: number;
  tone?: Tone;
}) {
  const fill =
    tone === "forest"
      ? colors.forest
      : tone === "amber"
        ? colors.amber
        : colors.rust;
  return (
    <View style={s.track}>
      <View
        style={{
          width: `${pct}%`,
          height: "100%",
          borderRadius: 4,
          backgroundColor: fill,
        }}
      />
    </View>
  );
}

export function Pill({
  tone,
  children,
  style,
}: {
  tone: Tone;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[s.pill, { backgroundColor: toneColors[tone].bg }, style]}>
      <T
        style={{ color: toneColors[tone].fg, fontSize: 11, fontWeight: "600" }}
      >
        {children}
      </T>
    </View>
  );
}

export function Note({
  children,
  icon = "information-circle-outline",
}: {
  children: ReactNode;
  icon?: IconName;
}) {
  return (
    <View style={s.note}>
      <Ionicons
        name={icon}
        size={17}
        color={colors.forest}
        style={{ marginTop: 1 }}
      />
      <T
        style={{
          flex: 1,
          fontSize: 13,
          lineHeight: 19,
          color: colors.forest,
        }}
      >
        {children}
      </T>
    </View>
  );
}

export function Stamp({ label, caption }: { label: string; caption: string }) {
  return (
    <View style={s.stamp}>
      <T
        serif
        style={{ color: colors.forest, fontWeight: "700", fontSize: 16 }}
      >
        {label}
      </T>
      <T mono style={{ color: colors.forest, fontSize: 7, letterSpacing: 0.4 }}>
        {caption}
      </T>
    </View>
  );
}

/* ---------- Buttons ---------- */

type Variant = "primary" | "outline" | "ghost" | "danger";

/** Shared button with primary / outline / ghost / danger variants. */
export function Button({
  label,
  onPress,
  variant = "primary",
  style,
  disabled,
}: {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  const look: Record<
    Variant,
    { bg: string; fg: string; border?: string; weight: "600" | "700" }
  > = {
    primary: { bg: colors.forest, fg: colors.white, weight: "700" },
    outline: {
      bg: colors.white,
      fg: colors.ink,
      border: colors.ink,
      weight: "700",
    },
    ghost: { bg: colors.forestPale, fg: colors.forest, weight: "600" },
    danger: {
      bg: colors.rust,
      fg: colors.white,
      weight: "700",
    },
  };
  const v = look[variant];
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn,
        {
          backgroundColor: v.bg,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
        v.border ? { borderWidth: 1.5, borderColor: v.border } : null,
        style,
      ]}
    >
      <T
        style={{
          color: v.fg,
          fontWeight: v.weight,
          fontSize: 15,
          textAlign: "center",
        }}
      >
        {label}
      </T>
    </Pressable>
  );
}

type ConfirmAction = {
  label: string;
  variant?: Variant;
  onPress: () => void;
};

/**
 * Styled confirmation modal.
 *
 * - `horizontal` puts actions side by side (first action on the left).
 * - `dismissible={false}` blocks backdrop taps and Android back; the user must
 *   choose one of the actions. Used for the "profile incomplete" gate.
 */
export function ConfirmDialog({
  visible,
  title,
  message,
  actions,
  actionRows,
  onClose,
  horizontal = false,
  dismissible = true,
}: {
  visible: boolean;
  title: string;
  message: string;
  actions?: ConfirmAction[];
  actionRows?: ConfirmAction[][];
  onClose: () => void;
  horizontal?: boolean;
  dismissible?: boolean;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (dismissible) onClose();
      }}
    >
      <Pressable
        style={s.dialogBackdrop}
        onPress={dismissible ? onClose : undefined}
      >
        <Pressable style={s.dialogSheet} onPress={() => {}}>
          <T serif style={s.dialogTitle}>
            {title}
          </T>
          <T style={s.dialogMessage}>{message}</T>
          <View
            style={{
              flexDirection: actionRows ? "column" : horizontal ? "row" : "column",
              gap: 8,
              marginTop: 18,
            }}
          >
            {actionRows
              ? actionRows.map((row, rowIndex) => (
                  <View key={rowIndex} style={{ flexDirection: "row", gap: 8 }}>
                    {row.map((action) => (
                      <Button
                        key={action.label}
                        label={action.label}
                        variant={action.variant ?? "primary"}
                        onPress={action.onPress}
                        style={{ flex: 1, paddingHorizontal: row.length > 1 ? 10 : 18 }}
                      />
                    ))}
                  </View>
                ))
              : actions?.map((action) => (
                  <Button
                    key={action.label}
                    label={action.label}
                    variant={action.variant ?? "primary"}
                    onPress={action.onPress}
                    style={horizontal ? { flex: 1, paddingHorizontal: 10 } : undefined}
                  />
                ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function TabSwitch({
  tabs,
  active,
  onChange,
}: {
  tabs: string[];
  active: number;
  onChange: (index: number) => void;
}) {
  return (
    <View style={s.tabSwitch}>
      {tabs.map((label, i) => (
        <Pressable
          key={label}
          onPress={() => onChange(i)}
          style={[s.tabItem, i === active && s.tabItemActive]}
        >
          <T
            style={{
              fontWeight: "600",
              fontSize: 13,
              color: i === active ? colors.white : colors.forest,
            }}
          >
            {label}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

export function Toggle({
  value,
  onValueChange,
}: {
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      style={[s.toggle, value && { backgroundColor: colors.forest }]}
    >
      <View style={[s.knob, value && { left: 21 }]} />
    </Pressable>
  );
}

/* ---------- Form fields ---------- */

type FieldProps = Omit<TextInputProps, "style"> & {
  label: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Label + TextInput field.
 * Numeric fields select their existing value on focus so typing replaces it.
 */
export function Field({ label, style, onFocus, onBlur, ...input }: FieldProps) {
  const [focused, setFocused] = useState(false);
  const scrollToInput = useContext(ScrollToInputContext);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const numericKeyboard =
    input.keyboardType === "decimal-pad" ||
    input.keyboardType === "number-pad" ||
    input.keyboardType === "numeric";
  return (
    <View style={[s.field, style]}>
      <T style={s.fieldLabel}>{label}</T>
      <TextInput
        ref={inputRef}
        placeholderTextColor={colors.muted}
        {...input}
        selectTextOnFocus={input.selectTextOnFocus ?? numericKeyboard}
        onFocus={(e) => {
          setFocused(true);
          scrollToInput?.(inputRef.current);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[s.input, focused && { borderColor: colors.forest }]}
      />
    </View>
  );
}

export function PasswordField({ label, style, ...input }: Omit<FieldProps, "secureTextEntry">) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={{ position: "relative" }}>
      <Field label={label} style={style} {...input} secureTextEntry={!visible} />
      <Pressable
        onPress={() => setVisible((v) => !v)}
        style={{ position: "absolute", right: 14, top: 34, paddingVertical: 4 }}
      >
        <T style={{ color: colors.forest, fontSize: 12, fontWeight: "600" }}>
          {visible ? "Hide" : "Show"}
        </T>
      </Pressable>
    </View>
  );
}

/** Four-box code input used by registration and password reset. */
export function CodeInput({
  length = 4,
  value,
  onChange,
  autoFocus = false,
}: {
  length?: number;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
}) {
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const scrollToInput = useContext(ScrollToInputContext);

  useEffect(() => {
    if (!autoFocus) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 300);
    return () => clearTimeout(timer);
  }, [autoFocus]);

  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      accessibilityRole="button"
      accessibilityLabel={`Enter the ${length}-digit code`}
      style={{ marginVertical: 16, position: "relative" }}
    >
      <TextInput
        ref={inputRef}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          opacity: 0.01,
          color: "transparent",
          backgroundColor: "transparent",
        }}
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, "").slice(0, length))}
        onFocus={() => scrollToInput?.(inputRef.current)}
        keyboardType="number-pad"
        inputMode="numeric"
        autoFocus={autoFocus}
        maxLength={length}
        caretHidden
        showSoftInputOnFocus
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        pointerEvents="none"
      />
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 12 }}>
        {Array.from({ length }, (_, i) => (
          <View
            key={i}
            style={{
              width: 52,
              height: 60,
              borderRadius: radius.base,
              borderWidth: 1.5,
              borderColor: value.length === i ? colors.forest : colors.line,
              backgroundColor: value.length === i ? colors.lime : colors.white,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <T style={{ fontSize: 24, fontWeight: "700", color: colors.ink }}>{value[i] || ""}</T>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

export function FieldRow({ children }: { children: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", gap: 14 }}>
      {React.Children.map(children, (child) => (
        <View style={{ flex: 1 }}>{child}</View>
      ))}
    </View>
  );
}

/** Dropdown-style selector backed by a pressable box. */
export function SelectField({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[s.field, open && { zIndex: 50 }]}>
      <T style={s.fieldLabel}>{label}</T>
      <View style={s.selectWrap}>
        <Pressable onPress={() => setOpen((o) => !o)} style={s.selectBox}>
          <T mono style={{ fontSize: 15 }}>
            {value}
          </T>
          <Ionicons
            name={open ? "chevron-up" : "chevron-down"}
            size={16}
            color={colors.sage}
          />
        </Pressable>
        {open && (
          <View style={s.dropdown}>
            <ScrollView
              style={{ maxHeight: 220 }}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
            >
              {options.map((o) => (
                <Pressable
                  key={o}
                  onPress={() => {
                    onChange(o);
                    setOpen(false);
                  }}
                  style={s.dropItem}
                >
                  <T
                    style={{
                      fontSize: 14,
                      fontWeight: o === value ? "700" : "400",
                      color: o === value ? colors.forest : colors.ink,
                    }}
                  >
                    {o}
                  </T>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
      </View>
    </View>
  );
}

/* ---------- Styles ---------- */

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  inner: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 40 },

  appbar: {
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  appbarOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
  appbarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.42)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    borderRadius: radius.base,
    paddingHorizontal: 6,
    paddingVertical: 6,
    shadowColor: colors.ink,
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  appbarBlurClip: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.base,
    overflow: "hidden",
  },
  appbarTitle: {
    flex: 1,
    textAlign: "center",
    fontWeight: "600",
    fontSize: 18,
    letterSpacing: -0.2,
    color: colors.forest,
  },
  squareBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.base,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  dotBadge: {
    position: "absolute",
    top: -3,
    right: -3,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.rust,
    borderWidth: 2,
    borderColor: colors.paper,
  },

  eyebrow: {
    fontSize: 11,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: colors.sage,
    fontWeight: "500",
  },
  sectionTitle: {
    fontWeight: "600",
    fontSize: 20,
    marginTop: 24,
    marginBottom: 12,
    color: colors.forest,
    letterSpacing: -0.2,
  },

  authHero: {
    backgroundColor: colors.ink,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingBottom: 30,
  },
  authBrandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  authBrand: { fontSize: 36, fontWeight: "600", color: colors.white, letterSpacing: -0.8 },
  authTagline: {
    fontSize: 10,
    color: "rgba(255,255,255,0.58)",
    textTransform: "uppercase",
    letterSpacing: 1.1,
    marginTop: 2,
  },
  authTitles: { alignItems: "center", alignSelf: "stretch" },
  authLogoWrap: {
    width: 74,
    aspectRatio: 940 / 788,
    borderRadius: 18,
    backgroundColor: "#134D01",
    borderWidth: 1,
    borderColor: "#134D01",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  authLogo: { width: "100%", height: "100%" },

  card: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.card,
    padding: 18,
    shadowColor: colors.ink,
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 2,
  },
  ledger: {
    position: "absolute",
    top: 0,
    left: 16,
    right: 16,
    height: 1,
    overflow: "hidden",
  },
  ledgerInner: {
    height: 2,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.line,
    borderRadius: 1,
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.line },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },

  track: {
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.paperDim,
    overflow: "hidden",
  },
  pill: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
  },
  note: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    backgroundColor: colors.forestPale,
    borderRadius: radius.base,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  stamp: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.forest,
    alignItems: "center",
    justifyContent: "center",
    transform: [{ rotate: "-8deg" }],
  },

  dialogBackdrop: {
    flex: 1,
    backgroundColor: "rgba(20,33,61,0.38)",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  dialogSheet: {
    backgroundColor: colors.paper,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 20,
    shadowColor: colors.ink,
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  dialogTitle: { fontSize: 20, fontWeight: "600", color: colors.ink },
  dialogMessage: { fontSize: 13, color: colors.inkSoft, lineHeight: 20, marginTop: 8 },
  btn: {
    minHeight: 46,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: radius.button,
    alignItems: "center",
    justifyContent: "center",
  },

  tabSwitch: {
    flexDirection: "row",
    backgroundColor: colors.lavenderPale,
    borderRadius: 999,
    padding: 4,
    marginBottom: 26,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    alignItems: "center",
  },
  tabItemActive: {
    backgroundColor: colors.forest,
    shadowColor: colors.forest,
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },

  toggle: {
    width: 42,
    height: 24,
    borderRadius: 100,
    backgroundColor: colors.line,
  },
  knob: {
    position: "absolute",
    top: 3,
    left: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.white,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 1.5,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },

  field: { marginBottom: 16, position: "relative" },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.inkSoft,
    marginBottom: 7,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  input: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.base,
    paddingVertical: 12,
    paddingHorizontal: 14,
    fontFamily: fonts.sansSemiBold,
    fontSize: 15,
    color: colors.ink,
  },
  selectBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.base,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  selectWrap: { position: "relative" },
  dropdown: {
    position: "absolute",
    top: "100%",
    left: 0,
    right: 0,
    marginTop: 6,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.base,
    overflow: "hidden",
    zIndex: 60,
    elevation: 12,
    shadowColor: "#000000",
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
  },
  dropItem: { paddingVertical: 11, paddingHorizontal: 14 },
});
