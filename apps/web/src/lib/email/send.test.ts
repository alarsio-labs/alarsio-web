import { afterEach, describe, expect, it, vi } from "vitest";

const { createTransport, sendMail } = vi.hoisted(() => ({ createTransport: vi.fn(), sendMail: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("nodemailer", () => ({ default: { createTransport } }));

const { sendMail: send } = await import("./send");

function fixture(port: string) {
  vi.stubEnv("SMTP_HOST", "smtp.example.test");
  vi.stubEnv("SMTP_PORT", port);
  vi.stubEnv("SMTP_USER", "sender@example.test");
  vi.stubEnv("SMTP_PASSWORD", "fixture-password");
  vi.stubEnv("EMAIL_FROM", "sender@example.test");
  createTransport.mockReturnValue({ sendMail });
  sendMail.mockResolvedValue({});
  return { to: "recipient@example.test", subject: "Fixture subject", text: "Plain", html: "<p>Plain</p>" };
}

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("SMTP submission", () => {
  it.each([["465", true, false], ["587", false, true]])("requires TLS on port %s", async (port, secure, requireTLS) => {
    const message = fixture(port);
    await expect(send(message)).resolves.toBe(true);
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ secure, requireTLS, disableFileAccess: true, disableUrlAccess: true, maxRecipients: 1, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 }));
    expect(sendMail).toHaveBeenCalledWith({ from: "sender@example.test", ...message });
  });

  it("rejects multi-address input without opening an SMTP connection", async () => {
    const message = fixture("587");
    await expect(send({ ...message, to: "first@example.test, second@example.test" })).resolves.toBe(false);
    expect(createTransport).not.toHaveBeenCalled();
  });

  it("returns failure without exposing provider detail", async () => {
    const message = fixture("587");
    sendMail.mockRejectedValue(new Error("provider response"));
    await expect(send(message)).resolves.toBe(false);
  });
});
