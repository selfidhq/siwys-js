import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import ReceiveMolecule from "./ReceiveMolecule";
import QRCode from "../signin/QrCode";
import { detectExtension, requestExtensionReceive } from "../../utils/extensionBridge";

jest.mock("../signin/QrCode", () => ({
  __esModule: true,
  default: jest.fn(() => <div data-testid="qr-code" />),
}));

jest.mock("../../utils/extensionBridge", () => {
  const actual = jest.requireActual("../../utils/extensionBridge");
  return {
    ...actual,
    detectExtension: jest.fn(),
    requestExtensionReceive: jest.fn(),
    resolveDesktopExtensionStoreUrl: jest.fn(() => "https://store.example/extension"),
  };
});

const attestationUrl = "https://dev.selfid.link/attest/did:test:molecule";
const detect = detectExtension as jest.Mock;
const requestReceive = requestExtensionReceive as jest.Mock;

describe("ReceiveMolecule", () => {
  beforeEach(() => {
    detect.mockReset();
    requestReceive.mockReset();
    window.open = jest.fn();
  });

  it("draws the attestation link in the QR and the receive button", () => {
    render(<ReceiveMolecule attestationUrl={attestationUrl} />);

    expect(screen.getByTestId("qr-code")).toBeInTheDocument();
    expect((QRCode as jest.Mock).mock.calls[0][0]).toEqual(
      expect.objectContaining({ value: attestationUrl, size: 200, level: "H" })
    );
    expect(screen.getByRole("button", { name: "Receive Molecule(s)" })).toBeInTheDocument();
  });

  it("shows the install notice when the extension does not answer", async () => {
    detect.mockResolvedValue(false);
    render(<ReceiveMolecule attestationUrl={attestationUrl} />);

    fireEvent.click(screen.getByRole("button", { name: "Receive Molecule(s)" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "SELF browser extension not detected"
    );
    expect(window.open).toHaveBeenCalledWith("https://store.example/extension", "_blank");
  });

  it("asks the extension to open when it answers", async () => {
    detect.mockResolvedValue(true);
    requestReceive.mockImplementation((_request, onStatus) => {
      onStatus({ requestId: "receive-1", status: "pending" });
      return () => undefined;
    });
    render(
      <ReceiveMolecule
        attestationUrl={attestationUrl}
        partner={{ name: "DMV", imageUrl: "https://dmv.example/logo.png" }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Receive Molecule(s)" }));

    await waitFor(() => {
      expect(requestReceive).toHaveBeenCalledWith(
        {
          attestationUrl,
          partner: { name: "DMV", imageUrl: "https://dmv.example/logo.png" },
        },
        expect.any(Function)
      );
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(window.open).not.toHaveBeenCalled();
  });

  it("shows the popup error on the page", async () => {
    detect.mockResolvedValue(true);
    requestReceive.mockImplementation((_request, onStatus) => {
      onStatus({
        requestId: "receive-1",
        status: "error",
        error: "The SELF browser extension popup is blocked.",
      });
      return () => undefined;
    });
    render(<ReceiveMolecule attestationUrl={attestationUrl} />);

    fireEvent.click(screen.getByRole("button", { name: "Receive Molecule(s)" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The SELF browser extension popup is blocked."
    );
    expect(window.open).not.toHaveBeenCalled();
  });

  it("ignores a second click while detection is in flight", async () => {
    let resolveDetection: (value: boolean) => void = () => undefined;
    detect.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveDetection = resolve;
        })
    );
    render(<ReceiveMolecule attestationUrl={attestationUrl} />);

    const button = screen.getByRole("button", { name: "Receive Molecule(s)" });
    fireEvent.click(button);
    fireEvent.click(button);
    resolveDetection(false);

    await waitFor(() => {
      expect(detect).toHaveBeenCalledTimes(1);
    });
  });
});
