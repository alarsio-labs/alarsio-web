import { beforeEach, describe, expect, it, vi } from "vitest";
import { PendingButton } from "./pending-button";

const form = vi.hoisted(() => ({ pending: false }));
vi.mock("react-dom", () => ({ useFormStatus: () => ({ pending: form.pending }) }));

const tap = (onClick?: () => void) => {
  const button = PendingButton({ children: "Save", name: "decision", value: "approve", onClick });
  const preventDefault = vi.fn();
  button.props.onClick({ preventDefault });
  return { props: button.props, preventDefault };
};

beforeEach(() => {
  form.pending = false;
});

describe("PendingButton", () => {
  it("is an ordinary submit button until the form is sending", () => {
    const onClick = vi.fn();
    const { props, preventDefault } = tap(onClick);
    expect(props).toMatchObject({ type: "submit", name: "decision", value: "approve" });
    expect(props["aria-busy"]).toBeUndefined();
    expect(preventDefault).not.toHaveBeenCalled();
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("refuses a second tap while the form is sending, and stays enabled so its value is sent", () => {
    form.pending = true;
    const onClick = vi.fn();
    const { props, preventDefault } = tap(onClick);
    expect(props["aria-busy"]).toBe(true);
    expect(props["aria-disabled"]).toBe(true);
    expect(props.disabled).toBeUndefined();
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(onClick).not.toHaveBeenCalled();
  });
});
