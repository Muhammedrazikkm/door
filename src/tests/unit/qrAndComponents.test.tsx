import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import "@/locales/i18n";
import { changeAppLanguage } from "@/locales/i18n";
import { buildPublicQrUrl, generateQrPngDataUrl, generateQrSvgString } from "@/services/qr/qrService";
import { InteractiveDemo } from "@/pages/public/InteractiveDemo";
import { HomePage } from "@/pages/public/HomePage";

describe("QR Generation & Multilingual RTL", () => {
  it("builds production QR URLs without private user data", () => {
    const url = buildPublicQrUrl("AbC123XyZ9876543");
    expect(url).toBe("https://door.nestmategroup.online/visit/AbC123XyZ9876543");
  });

  it("generates scannable SVG QR output", async () => {
    const svg = await generateQrSvgString("https://door.nestmategroup.online/visit/AbC123XyZ9876543");
    expect(svg).toContain("<svg");
    expect(svg).toContain("</svg>");
  });

  it("generates PNG QR data URL", async () => {
    const png = await generateQrPngDataUrl("https://door.nestmategroup.online/visit/AbC123XyZ9876543");
    expect(png.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("switches languages and sets RTL direction for Arabic", async () => {
    await changeAppLanguage("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.lang).toBe("ar");

    await changeAppLanguage("en");
    expect(document.documentElement.dir).toBe("ltr");
  });
});

describe("Public UI & Interactive Demo", () => {
  it("renders homepage hero and interactive demo badge", () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Turn Any Entrance QR Code Into a Smart Digital Doorbell/i)).toBeInTheDocument();
    expect(screen.getByText(/Interactive Product Demo/i)).toBeInTheDocument();
  });

  it("allows stepping through the interactive demo preview", async () => {
    const user = userEvent.setup();
    render(<InteractiveDemo />);
    await user.click(screen.getByRole("button", { name: /Open Simulated Visitor Screen/i }));
    expect(screen.getByText(/Demo Two-Way Chat Preview/i)).toBeInTheDocument();
  });
});
