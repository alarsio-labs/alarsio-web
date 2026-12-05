import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native";
import { Stack } from "expo-router";

import type { AvatarApi } from "../../auth/avatar";
import type { DeleteResult } from "../../auth/delete-account";
import i18n from "../../i18n";
import { ToastProvider } from "../../ui/Toast";
import {
  DeleteAccountScreen,
  type DeleteAccountScreenProps,
} from "../DeleteAccountScreen";

// The toast reads the safe-area insets, which need a native provider.
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default,
);
jest.mock("expo-router", () => ({ Stack: { Screen: jest.fn(() => null) } }));
jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: { addEventListener: () => () => undefined },
}));

const connection = (isConnected: boolean) => ({
  addEventListener: (
    listener: (s: {
      isConnected: boolean;
      isInternetReachable: boolean;
    }) => void,
  ) => {
    listener({ isConnected, isInternetReachable: isConnected });
    return () => undefined;
  },
});

const user = {
  id: "0a000000-0000-4000-8000-00000000000a",
  email: "asha.rao@x.in",
};
const fakeAvatar = (): AvatarApi => ({
  getUri: () => null,
  subscribe: () => () => undefined,
  load: jest.fn(async () => undefined),
  refresh: jest.fn(async () => undefined),
  change: jest.fn(async () => "cancelled" as const),
  remove: jest.fn(async () => true),
  clear: jest.fn(),
});

const show = (props: Partial<DeleteAccountScreenProps> = {}) =>
  render(
    <ToastProvider>
      <DeleteAccountScreen
        user={user}
        unsentCounts={async () => ({ waiting: 0, needFix: 0 })}
        avatar={fakeAvatar()}
        checkPassword={jest.fn(async () => true)}
        deleteAccount={jest.fn(async (): Promise<DeleteResult> => "deleted")}
        signOut={jest.fn(async () => undefined)}
        netInfo={connection(true)}
        {...props}
      />
    </ToastProvider>,
  );

const type = (password: string) =>
  fireEvent.changeText(
    screen.getByLabelText("Type your password to confirm"),
    password,
  );
const press = (name: string) =>
  fireEvent.press(screen.getByRole("button", { name }));
const confirm = () =>
  fireEvent.press(
    within(screen.getByTestId("confirm-dialog")).getByRole("button", {
      name: "Delete account",
    }),
  );

describe("DeleteAccountScreen", () => {
  it("says what is removed and what stays, and names the audit exception", async () => {
    await show();
    expect(screen.getByText("What is removed")).toBeTruthy();
    expect(screen.getByText("What stays")).toBeTruthy();
    expect(
      screen.getByText(/Audit rows, with your user id, for 3 years/),
    ).toBeTruthy();
    expect(jest.mocked(Stack.Screen).mock.calls.at(-1)![0]).toEqual({
      options: { title: "Delete account" },
    });
  });

  it("keeps the button off until a password is typed, and while offline", async () => {
    await show();
    expect(
      screen.getByRole("button", { name: "Delete account" }).props
        .accessibilityState?.disabled,
    ).toBe(true);
    await type("secret");
    expect(
      screen.getByRole("button", { name: "Delete account" }).props
        .accessibilityState?.disabled,
    ).toBeFalsy();
    await screen.unmount();
    await show({ netInfo: connection(false) });
    await type("secret");
    expect(
      screen.getByRole("button", { name: "Delete account" }).props
        .accessibilityState?.disabled,
    ).toBe(true);
    expect(
      screen.getByText("Connect to the internet to delete your account."),
    ).toBeTruthy();
  });

  it("warns about unsent records", async () => {
    await show({ unsentCounts: async () => ({ waiting: 2, needFix: 0 }) });
    expect(await screen.findByText("Send your records first")).toBeTruthy();
    expect(screen.getByText(/2 records waiting to send/)).toBeTruthy();
  });

  it("deletes the photo, then the account, then signs out", async () => {
    const calls: string[] = [];
    const avatar = {
      ...fakeAvatar(),
      remove: jest.fn(async () => (calls.push("photo"), true)),
    };
    const deleteAccount = jest.fn(
      async (): Promise<DeleteResult> => (calls.push("account"), "deleted"),
    );
    const signOut = jest.fn(async () => void calls.push("signOut"));
    const checkPassword = jest.fn(async () => true);
    await show({ avatar, deleteAccount, signOut, checkPassword });
    await type("secret");
    await press("Delete account");
    expect(deleteAccount).not.toHaveBeenCalled();
    await confirm();
    expect(checkPassword).toHaveBeenCalledWith(user.email, "secret");
    expect(calls).toEqual(["photo", "account", "signOut"]);
  });

  it("changes nothing when the password is wrong", async () => {
    const deleteAccount = jest.fn();
    const avatar = fakeAvatar();
    await show({ checkPassword: async () => false, deleteAccount, avatar });
    await type("nope");
    await press("Delete account");
    await confirm();
    expect(
      await screen.findByText(
        "The password is wrong, or there is no connection. Nothing was changed.",
      ),
    ).toBeTruthy();
    expect(deleteAccount).not.toHaveBeenCalled();
    expect(avatar.remove).not.toHaveBeenCalled();
  });

  it.each([
    ["soleOwner", "Make another person an owner on the web first."],
    ["rateLimited", "Try again later."],
    ["failed", "Could not delete. Nothing was changed."],
  ] as const)(
    "does not sign out when the server says %s",
    async (result, message) => {
      const signOut = jest.fn();
      await show({ deleteAccount: async () => result, signOut });
      await type("secret");
      await press("Delete account");
      await confirm();
      expect(await screen.findByText(message)).toBeTruthy();
      expect(signOut).not.toHaveBeenCalled();
    },
  );

  it("keeps the account when the person cancels the last question", async () => {
    const deleteAccount = jest.fn();
    await show({ deleteAccount });
    await type("secret");
    await press("Delete account");
    await fireEvent.press(
      screen.getByRole("button", { name: "Keep my account" }),
    );
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("reads in Hindi when the language is Hindi", async () => {
    try {
      await act(() => i18n.changeLanguage("hi"));
      await show();
      expect(screen.getByText("क्या हट जाएगा")).toBeTruthy();
      await screen.unmount();
    } finally {
      await act(() => i18n.changeLanguage("en"));
    }
  });
});
