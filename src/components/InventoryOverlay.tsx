import React, { useMemo, useState } from 'react';
import { HudSnapshot, InventoryItemId, InventorySlotItem } from '../engine/types';

interface InventoryOverlayProps {
  open: boolean;
  hud: HudSnapshot;
  onClose: () => void;
  onUseItem: (itemId: InventoryItemId) => { ok: boolean; message: string };
  onCombineItems: (a: InventoryItemId, b: InventoryItemId) => { ok: boolean; message: string };
  onDropItem: (itemId: InventoryItemId) => { ok: boolean; message: string };
  onEquipTool: (tool: NonNullable<HudSnapshot['inventory']['equippedTool']>) => void;
}

const CATEGORY_LABEL: Record<InventorySlotItem['category'], string> = {
  tactical: 'TACTICAL',
  equipment: 'EQUIPMENT',
  consumable: 'MEDICAL',
  key: 'SECTOR KEY',
  key_item: 'SECTOR KEY',
  tool: 'TOOL',
  crafted: 'IMPROVISED',
};

function ItemSchematicIcon({ id }: { id: InventoryItemId }) {
  if (id === 'med_oxygen_kit') {
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="3" y="6" width="18" height="13" />
        <path d="M9 6V4h6v2M12 9.5v6M9 12.5h6" />
      </svg>
    );
  }
  if (id === 'noise_decoy') {
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="12" cy="12" r="3" />
        <path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9" />
      </svg>
    );
  }
  if (id === 'chem_flare' || id === 'flash_lure') {
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="10" y="9" width="4" height="11" />
        <path d="M12 3v3M8.5 5.5l2 2M15.5 5.5l-2 2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="4" y="5" width="16" height="14" />
      <path d="M8 9h8M8 13h5" />
    </svg>
  );
}

export const InventoryOverlay: React.FC<InventoryOverlayProps> = ({
  open,
  hud,
  onClose,
  onUseItem,
  onCombineItems,
  onDropItem,
  onEquipTool,
}) => {
  const items = useMemo(() => hud.inventory.items ?? [], [hud.inventory.items]);
  const [selectedId, setSelectedId] = useState<InventoryItemId | null>(null);
  const [combineSource, setCombineSource] = useState<InventoryItemId | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!open) return null;

  const selectedItem =
    items.find((it) => it.id === selectedId) ?? items[0] ?? null;

  const canCraftFlashLure =
    hud.inventory.chemFlares > 0 && hud.inventory.noiseDecoys > 0;
  const canCraftBypass =
    hud.inventory.keyItems.includes('repair_toolkit') &&
    hud.inventory.keyItems.includes('wiring_kit');

  const handleSelectItem = (item: InventorySlotItem) => {
    if (combineSource && combineSource !== item.id) {
      const res = onCombineItems(combineSource, item.id);
      setFeedback(res.message);
      setCombineSource(null);
      setSelectedId(item.id);
      return;
    }
    setSelectedId(item.id);
    setFeedback(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#07080a]/92 p-4 sm:p-8 animate-panel-in">
      <div className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-[#0d0f13] border border-[#22262f] text-[#e5e2d9]">
        {/* Header Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#22262f]">
          <div>
            <div className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#989b9f]">
              FIELD EQUIPMENT &amp; INVENTORY
            </div>
            <h2 className="font-display text-xl font-semibold tracking-[0.06em] uppercase text-[#e5e2d9] mt-0.5">
              Subject Kit Manifest
            </h2>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-4 font-mono-tech text-[11px] text-[#989b9f] tabular-nums">
              <span>BATTERY {hud.batteryPct}%</span>
              <span className="text-[#22262f]">|</span>
              <span>COMPOSURE {hud.composurePct}%</span>
              <span className="text-[#22262f]">|</span>
              <span>SLOTS {items.length}/12</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 border border-[#22262f] hover:border-[#d6b87a] font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[#e5e2d9] transition-colors cursor-pointer"
            >
              CLOSE [I]
            </button>
          </div>
        </div>

        {/* Main 2-Column Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0 overflow-hidden">
          {/* Left: Equipment Slots + Item Grid */}
          <div className="lg:col-span-7 flex flex-col border-b lg:border-b-0 lg:border-r border-[#22262f] overflow-y-auto p-6 space-y-6">
            {/* Active Equipment Slot Strip */}
            <div>
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[#646972] mb-2.5">
                EQUIPPED FIELD SLOT
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {(
                  [
                    { id: 'flashlight', label: 'TORCH', qty: `${hud.batteryPct}%` },
                    { id: 'noise_decoy', label: 'DECOY', qty: `x${hud.inventory.noiseDecoys}` },
                    { id: 'chem_flare', label: 'FLARE', qty: `x${hud.inventory.chemFlares}` },
                    { id: 'flash_lure', label: 'FLASH-LURE', qty: `x${hud.inventory.flashLures ?? 0}` },
                    { id: 'bypass_charge', label: 'BYPASS', qty: `x${hud.inventory.bypassCharges ?? 0}` },
                  ] as const
                ).map((slot) => {
                  const active = (hud.inventory.equippedTool ?? 'flashlight') === slot.id;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => onEquipTool(slot.id)}
                      className={`px-2.5 py-2 border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#12151b] border-[#d6b87a] text-[#e5e2d9]'
                          : 'bg-[#07080a] border-[#22262f] text-[#989b9f] hover:border-[#3c4352]'
                      }`}
                    >
                      <div className="font-mono-tech text-[10px] tracking-[0.12em] truncate">
                        {slot.label}
                      </div>
                      <div className="font-mono-tech text-xs text-[#d6b87a] tabular-nums mt-0.5">
                        {slot.qty}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Inventory Grid */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <span className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[#646972]">
                  CARRIED ITEMS {combineSource ? '— SELECT TARGET TO COMBINE' : ''}
                </span>
                {combineSource && (
                  <button
                    type="button"
                    onClick={() => setCombineSource(null)}
                    className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#d6b87a] hover:underline cursor-pointer"
                  >
                    CANCEL COMBINE
                  </button>
                )}
              </div>

              {items.length === 0 ? (
                <div className="border border-[#22262f] bg-[#07080a] p-8 text-center font-mono-tech text-xs text-[#646972]">
                  NO ITEMS CARRIED — SEARCH MAINTENANCE LOCKERS AND SUPPLY CABINETS
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {items.map((item) => {
                    const isSelected = selectedItem?.id === item.id;
                    const isCombineSource = combineSource === item.id;
                    const isCombineMatch = Boolean(
                      combineSource &&
                        combineSource !== item.id &&
                        item.combinableWith?.includes(combineSource),
                    );
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectItem(item)}
                        className={`p-3 border text-left transition-colors cursor-pointer ${
                          isCombineSource || isCombineMatch
                            ? 'bg-[#171510] border-[#d6b87a]'
                            : isSelected
                              ? 'bg-[#12151b] border-[#3c4352]'
                              : 'bg-[#07080a] border-[#22262f] hover:border-[#3c4352]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[#989b9f]">
                          <ItemSchematicIcon id={item.id} />
                          <span className="font-mono-tech text-xs text-[#e5e2d9] tabular-nums">
                            x{item.quantity}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-[#e5e2d9] mt-2.5 truncate">
                          {item.name}
                        </div>
                        <div className="flex items-center justify-between mt-1.5">
                          <span className="font-mono-tech text-[9px] tracking-[0.14em] text-[#646972]">
                            {CATEGORY_LABEL[item.category]}
                          </span>
                          <span className="font-mono-tech text-[9px] text-[#989b9f] tabular-nums">
                            {item.conditionPct}%
                          </span>
                        </div>
                        <div className="h-[2px] w-full bg-[#1a1e26] mt-1.5">
                          <div
                            className="h-full bg-[#d6b87a]"
                            style={{ width: `${item.conditionPct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Field Assembly / Combination Strip */}
            <div className="border-t border-[#22262f] pt-4">
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[#646972] mb-2.5">
                FIELD ASSEMBLY SCHEMATICS
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={!canCraftFlashLure}
                  onClick={() => {
                    const res = onCombineItems('chem_flare', 'noise_decoy');
                    setFeedback(res.message);
                  }}
                  className={`p-3 border text-left transition-colors ${
                    canCraftFlashLure
                      ? 'bg-[#07080a] border-[#22262f] hover:border-[#d6b87a] cursor-pointer'
                      : 'bg-[#07080a] border-[#181b22] opacity-45 cursor-not-allowed'
                  }`}
                >
                  <div className="font-mono-tech text-[11px] uppercase tracking-[0.12em] text-[#e5e2d9]">
                    IMPROVISED FLASH-LURE
                  </div>
                  <div className="font-mono-tech text-[10px] text-[#989b9f] mt-1">
                    1x Chemical Flare + 1x Acoustic Decoy
                  </div>
                </button>
                <button
                  type="button"
                  disabled={!canCraftBypass}
                  onClick={() => {
                    const res = onCombineItems('repair_toolkit', 'wiring_kit');
                    setFeedback(res.message);
                  }}
                  className={`p-3 border text-left transition-colors ${
                    canCraftBypass
                      ? 'bg-[#07080a] border-[#22262f] hover:border-[#d6b87a] cursor-pointer'
                      : 'bg-[#07080a] border-[#181b22] opacity-45 cursor-not-allowed'
                  }`}
                >
                  <div className="font-mono-tech text-[11px] uppercase tracking-[0.12em] text-[#e5e2d9]">
                    CIRCUIT BYPASS CELL
                  </div>
                  <div className="font-mono-tech text-[10px] text-[#989b9f] mt-1">
                    Maintenance Toolkit + Insulated Wiring Kit
                  </div>
                </button>
              </div>
            </div>
          </div>

          {/* Right: Detailed Inspection Panel */}
          <div className="lg:col-span-5 flex flex-col justify-between p-6 bg-[#0a0c10] overflow-y-auto">
            {selectedItem ? (
              <div className="space-y-5">
                <div className="border-b border-[#22262f] pb-4">
                  <div className="flex items-center justify-between font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[#d6b87a]">
                    <span>{CATEGORY_LABEL[selectedItem.category]}</span>
                    <span className="tabular-nums">QTY {selectedItem.quantity}</span>
                  </div>
                  <h3 className="font-display text-lg font-semibold uppercase tracking-[0.04em] text-[#e5e2d9] mt-1">
                    {selectedItem.name}
                  </h3>
                </div>

                {/* Condition Telemetry */}
                <div>
                  <div className="flex items-center justify-between font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#989b9f] mb-1.5">
                    <span>STRUCTURAL INTEGRITY</span>
                    <span className="tabular-nums text-[#e5e2d9]">{selectedItem.conditionPct}%</span>
                  </div>
                  <div className="h-1 bg-[#181b22]">
                    <div
                      className="h-full bg-[#d6b87a]"
                      style={{ width: `${selectedItem.conditionPct}%` }}
                    />
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-[#989b9f]">
                  {selectedItem.description}
                </p>

                {/* Item Action Controls */}
                <div className="flex flex-wrap gap-2 pt-2">
                  {selectedItem.usable && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = onUseItem(selectedItem.id);
                        setFeedback(res.message);
                      }}
                      className="px-4 py-2 bg-[#d6b87a] text-[#07080a] font-mono-tech text-[11px] font-semibold uppercase tracking-[0.14em] hover:bg-[#e4ca90] transition-colors cursor-pointer"
                    >
                      USE / DEPLOY
                    </button>
                  )}
                  {selectedItem.combinableWith && selectedItem.combinableWith.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setCombineSource(
                          combineSource === selectedItem.id ? null : selectedItem.id,
                        )
                      }
                      className="px-4 py-2 border border-[#3c4352] hover:border-[#d6b87a] font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[#e5e2d9] transition-colors cursor-pointer"
                    >
                      {combineSource === selectedItem.id ? 'SELECT PARTNER...' : 'COMBINE'}
                    </button>
                  )}
                  {selectedItem.droppable && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = onDropItem(selectedItem.id);
                        setFeedback(res.message);
                      }}
                      className="px-4 py-2 border border-[#22262f] hover:border-[#b93838] font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[#989b9f] hover:text-[#e5e2d9] transition-colors cursor-pointer"
                    >
                      DROP ONE
                    </button>
                  )}
                </div>

                {feedback && (
                  <div className="border border-[#22262f] bg-[#12151b] px-3 py-2 font-mono-tech text-[11px] text-[#d6b87a]">
                    {feedback}
                  </div>
                )}
              </div>
            ) : (
              <div className="font-mono-tech text-xs text-[#646972]">
                SELECT AN ITEM TO INSPECT SPECIFICATIONS
              </div>
            )}

            {/* Decoded Access Ciphers */}
            <div className="border-t border-[#22262f] pt-4 mt-6">
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[#646972] mb-2">
                DECODED ACCESS CIPHERS
              </div>
              {hud.inventory.decodedCodes.length === 0 ? (
                <div className="font-mono-tech text-[11px] text-[#646972]">
                  NONE RECORDED IN THIS SECTOR
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {hud.inventory.decodedCodes.map((code) => (
                    <span
                      key={code}
                      className="px-2.5 py-1 border border-[#22262f] bg-[#07080a] font-mono-tech text-xs text-[#d6b87a] tabular-nums"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
