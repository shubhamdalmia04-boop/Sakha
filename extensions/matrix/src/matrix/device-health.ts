// Matrix plugin module implements device health behavior.
export type MatrixManagedDeviceInfo = {
  deviceId: string;
  displayName: string | null;
  current: boolean;
};

export type MatrixDeviceHealthSummary = {
  currentDeviceId: string | null;
  staleOpenClawDevices: MatrixManagedDeviceInfo[];
  currentOpenClawDevices: MatrixManagedDeviceInfo[];
};

const SAKHA_DEVICE_NAME_PREFIX = "Sakha ";

export function isSakhaManagedMatrixDevice(displayName: string | null | undefined): boolean {
  return displayName?.startsWith(SAKHA_DEVICE_NAME_PREFIX) === true;
}

export function summarizeMatrixDeviceHealth(
  devices: MatrixManagedDeviceInfo[],
): MatrixDeviceHealthSummary {
  const currentDeviceId = devices.find((device) => device.current)?.deviceId ?? null;
  const openClawDevices = devices.filter((device) =>
    isSakhaManagedMatrixDevice(device.displayName),
  );
  return {
    currentDeviceId,
    staleOpenClawDevices: openClawDevices.filter((device) => !device.current),
    currentOpenClawDevices: openClawDevices.filter((device) => device.current),
  };
}
