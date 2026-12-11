import type { NetworkNode, RadioType, WeatherState } from '../types/network';
import { RADIO_SPECS } from './radios';
import { isNodeOperational } from './linkModel';

/**
 * Advances node battery, solar charging, and generator fuel for `deltaHours`.
 */
export function stepNodePower(
  nodes: NetworkNode[],
  deltaHours: number,
  weather: WeatherState
): { updatedNodes: NetworkNode[]; energyUsedWh: number } {
  let energyUsedWh = 0;

  const updatedNodes = nodes.map((node) => {
    if (node.status === 'dead' || node.status === 'flooded') return node;

    const activeRadios = node.radios.filter((r) => !node.disabledRadios.includes(r));
    const radioDrain = activeRadios.reduce((acc, r) => acc + RADIO_SPECS[r].idleDrainPerHour, 0);
    const baseDrain = node.drainRatePerHour * 0.5 + radioDrain * 0.35;
    const effectiveDrain = (node.powerSavingMode ? baseDrain * 0.45 : baseDrain) * deltaHours;

    let netDeltaPct = -effectiveDrain;
    let generatorFuelPct = node.generatorFuelPct;
    let hasGridPower = node.hasGridPower;

    if (hasGridPower && node.powerSource === 'grid') {
      // Grid keeps battery topped up
      netDeltaPct = 4 * deltaHours;
    } else if (node.powerSource === 'generator' && generatorFuelPct > 0) {
      generatorFuelPct = Math.max(0, generatorFuelPct - 2.2 * deltaHours);
      netDeltaPct = 3 * deltaHours;
    } else if (node.powerSource === 'solar') {
      const solarCharge = 7.5 * weather.solarIrradiance * deltaHours;
      netDeltaPct += solarCharge;
    }

    energyUsedWh += (effectiveDrain / 100) * node.batteryCapacityWh;

    const nextBattery = Math.max(0, Math.min(100, node.batteryPct + netDeltaPct));
    const nextStatus =
      nextBattery <= 0
        ? 'out_of_power'
        : node.status === 'out_of_power' && nextBattery > 5
          ? 'ok'
          : node.status;

    return {
      ...node,
      batteryPct: Number(nextBattery.toFixed(1)),
      generatorFuelPct: Number(generatorFuelPct.toFixed(1)),
      status: nextStatus,
      // Auto-enter power-saving mode under 18% battery
      powerSavingMode: node.powerSavingMode || (nextBattery > 0 && nextBattery < 18),
    };
  });

  return { updatedNodes, energyUsedWh };
}

/**
 * Generates actionable battery-saver advice for a selected node.
 */
export function getBatterySaverAdvice(node: NetworkNode): {
  estimatedHoursLeft: number;
  recommendation: string;
  radiosToTurnOff: RadioType[];
} {
  const active = node.radios.filter((r) => !node.disabledRadios.includes(r));
  const drain = Math.max(0.5, active.reduce((acc, r) => acc + RADIO_SPECS[r].idleDrainPerHour, 0) * 0.5);
  const estimatedHoursLeft = Number(((node.batteryPct / drain) * (node.powerSavingMode ? 1.8 : 1)).toFixed(1));

  if (!isNodeOperational(node)) {
    return {
      estimatedHoursLeft: 0,
      recommendation: 'Node is offline. Restore power or clear flood damage to resume communications.',
      radiosToTurnOff: [],
    };
  }

  const highDrain = active.filter((r) => r === 'cellular' || r === 'wifi' || r === 'internet' || r === 'satellite');
  if (node.batteryPct < 30 && highDrain.length > 0 && active.some((r) => r === 'lora' || r === 'ble')) {
    return {
      estimatedHoursLeft,
      recommendation: `Battery at ${node.batteryPct.toFixed(0)}%. Turn off ${highDrain
        .map((r) => RADIO_SPECS[r].shortLabel)
        .join(', ')} and keep LoRa/BLE active to extend survival to ~${(estimatedHoursLeft * 2.1).toFixed(1)}h.`,
      radiosToTurnOff: highDrain,
    };
  }

  return {
    estimatedHoursLeft,
    recommendation:
      node.powerSource === 'solar'
        ? `Solar charging active. Estimated ${estimatedHoursLeft}h reserve at current draw.`
        : `Estimated ${estimatedHoursLeft}h remaining. Enable Power-Saving Mode under 25% battery.`,
    radiosToTurnOff: [],
  };
}
