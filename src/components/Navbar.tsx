import React, { useRef, useState } from 'react';
import { ActiveTab } from '../types';
import { Download, Upload, KeyRound, X, Check } from 'lucide-react';

interface NavbarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  accessPin: string;
  onSaveAccessPin: (pin: string) => void;
}

const TABS: { id: ActiveTab; label: string }[] = [
  { id: 'hoje', label: 'Hoje' },
  { id: 'quadro', label: 'Quadro' },
  { id: 'grade_revisao', label: 'Grade & Revisão' },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onTabChange,
  onExportBackup,
  onImportBackup,
  accessPin,
  onSaveAccessPin,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [pinDraft, setPinDraft] = useState(accessPin);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportBackup(file);
    }
    e.target.value = '';
  };

  const handleOpenPinModal = () => {
    setPinDraft(accessPin);
    setIsPinModalOpen(true);
  };

  const handleConfirmPin = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveAccessPin(pinDraft.trim());
    setIsPinModalOpen(false);
  };

  const handleClearPin = () => {
    setPinDraft('');
    onSaveAccessPin('');
    setIsPinModalOpen(false);
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-[#09090B]/90 backdrop-blur-md border-b border-zinc-800/80">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 h-14">
          {/* Zone 1: Single brand wordmark */}
          <button
            onClick={() => onTabChange('hoje')}
            className="text-base font-semibold tracking-tight text-zinc-100 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer font-display"
          >
            DevSprint
          </button>

          {/* Zone 2: 3 primary navigation tabs */}
          <nav className="hidden md:flex items-center gap-6 h-full" aria-label="Navegação principal">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => onTabChange(tab.id)}
                  className={`relative h-full flex items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  {isActive && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-500 rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: PIN IA + JSON Backup Export & Restore */}
          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
              aria-label="Selecionar arquivo JSON de backup"
            />

            <button
              type="button"
              onClick={handleOpenPinModal}
              title="Configurar PIN de acesso para recursos de IA"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                accessPin
                  ? 'text-indigo-300 bg-indigo-950/30 border-indigo-500/40 hover:bg-indigo-950/50'
                  : 'text-zinc-400 hover:text-zinc-100 bg-[#121215] hover:bg-zinc-800/80 border-zinc-800/80'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>PIN IA</span>
            </button>

            <button
              type="button"
              onClick={onExportBackup}
              title="Exportar backup completo (.json)"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-zinc-100 bg-[#121215] hover:bg-zinc-800/80 border border-zinc-800/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-zinc-400" />
              <span className="hidden sm:inline">Exportar</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Restaurar backup completo (.json)"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Restaurar</span>
            </button>
          </div>
        </div>

        {/* Compact mobile navigation row */}
        <nav
          className="md:hidden flex items-center gap-1 px-4 py-2 border-t border-zinc-800/80 bg-[#09090B]"
          aria-label="Navegação mobile"
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#121215] text-zinc-100 border border-zinc-800/80'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Discreet Access PIN Modal */}
      {isPinModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-[#121215] border border-zinc-800/80 rounded-xl p-5 text-zinc-100 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-zinc-800/80 pb-3">
              <div className="space-y-0.5">
                <span className="text-[11px] font-mono text-indigo-400">ACESSO À IA</span>
                <h3 className="text-sm font-semibold text-zinc-100 font-display">
                  Configurar PIN de Acesso
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPinModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-100 p-1 rounded-lg hover:bg-zinc-800/70 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmPin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-300 block" htmlFor="access-pin-input">
                  PIN de acesso do servidor (opcional)
                </label>
                <input
                  id="access-pin-input"
                  type="password"
                  value={pinDraft}
                  onChange={(e) => setPinDraft(e.target.value)}
                  maxLength={64}
                  autoComplete="off"
                  placeholder="Digite o PIN configurado no servidor..."
                  className="w-full px-3 py-2 bg-[#09090B] border border-zinc-800/80 rounded-lg text-xs font-mono text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                />
                <p className="text-[11px] text-zinc-500 leading-relaxed">
                  Salvo apenas no navegador e enviado no cabeçalho{' '}
                  <code className="text-zinc-400">x-access-pin</code> ao consultar a IA.
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
                {accessPin ? (
                  <button
                    type="button"
                    onClick={handleClearPin}
                    className="px-3 py-1.5 text-xs text-zinc-400 hover:text-red-300 cursor-pointer"
                  >
                    Remover PIN
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPinModalOpen(false)}
                    className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-800/60 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Salvar PIN</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
