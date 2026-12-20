import { AlertTriangle, Box, Cpu, RefreshCw } from 'lucide-react';
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

export interface Stage3DErrorBoundaryProps {
  children: ReactNode;
  onSwitchTo2D: () => void;
}

interface Stage3DErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/** Lightweight ErrorBoundary isolating WebGL / Three.js errors so 2D workbench views never crash. */
export class Stage3DErrorBoundary extends Component<
  Stage3DErrorBoundaryProps,
  Stage3DErrorBoundaryState
> {
  state: Stage3DErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): Stage3DErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'WebGL renderer failed to initialize.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error captured cleanly by boundary fallback UI without crashing the app
  }

  handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="flex-1 min-w-0 min-h-0 relative bg-[#11161C] vb-stage-grid flex items-center justify-center p-6">
          <div className="vb-bezel-panel rounded-xl p-5 max-w-md w-full text-center space-y-3">
            <div className="w-11 h-11 mx-auto rounded-lg bg-red-950/75 border border-red-500/45 flex items-center justify-center text-red-300 shadow-[0_0_16px_rgba(239,68,68,0.25)]">
              <AlertTriangle size={22} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                3D Bench Unavailable (WebGL Fallback)
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Your browser or GPU driver encountered a WebGL error while mounting the 3D studio stage.
                All 2D views and the MNA physics solver remain active.
              </p>
              {this.state.errorMessage && (
                <p className="mt-2 px-2.5 py-1.5 rounded bg-[#0b1016] border border-slate-800 text-[10px] vb-mono text-red-300/90 break-words">
                  {this.state.errorMessage}
                </p>
              )}
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={this.handleRetry}
                className="vb-btn px-3 py-1.5 rounded-md text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={13} />
                <span>Retry 3D Stage</span>
              </button>
              <button
                type="button"
                onClick={this.props.onSwitchTo2D}
                className="px-3 py-1.5 rounded-md text-xs font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/50 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Cpu size={13} />
                <span>Switch to 2D Breadboard</span>
              </button>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

/** Dark-Studio Suspense loading skeleton shown while the lazy 3D Three.js chunk downloads. */
export function Stage3DLoadingSkeleton() {
  return (
    <main className="flex-1 min-w-0 min-h-0 relative bg-[#11161C] vb-stage-grid overflow-hidden flex flex-col items-center justify-center p-6">
      {/* Skeleton top toolbar shimmer */}
      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-3 pointer-events-none opacity-70">
        <div className="h-8 w-64 rounded-lg bg-[#19212b] border border-slate-800 animate-pulse" />
        <div className="flex items-center gap-2">
          <div className="h-8 w-52 rounded-lg bg-[#19212b] border border-slate-800 animate-pulse" />
          <div className="h-8 w-44 rounded-lg bg-[#19212b] border border-slate-800 animate-pulse" />
        </div>
      </div>

      {/* Central dark-studio turntable loading card */}
      <div className="vb-bezel-panel rounded-xl px-6 py-5 flex flex-col items-center gap-3 shadow-2xl">
        <div className="w-12 h-12 rounded-xl bg-cyan-950/70 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shadow-[0_0_24px_rgba(34,211,238,0.22)] animate-pulse">
          <Box size={24} />
        </div>
        <div className="text-center">
          <div className="text-xs font-semibold uppercase tracking-widest text-slate-200">
            Initializing 3D Dark-Studio Bench
          </div>
          <div className="text-[10.5px] vb-mono text-slate-400 mt-1">
            Compiling procedural WebGL meshes &amp; cutaway shaders…
          </div>
        </div>
        <div className="w-48 h-1.5 rounded-full bg-[#0c1218] border border-slate-800 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-cyan-500/40 via-cyan-300 to-cyan-500/40 animate-pulse" />
        </div>
      </div>
    </main>
  );
}
