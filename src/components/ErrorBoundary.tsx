import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by ErrorBoundary:', error, errorInfo);
    this.setState({ error, errorInfo });
  }

  public handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--cream)] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 sm:p-8 max-w-lg w-full border border-red-200 shadow-2xl space-y-4 text-center">
            <div className="w-14 h-14 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto">
              <AlertTriangle size={32} />
            </div>
            
            <h2 className="text-xl font-bold text-[var(--brand)]">
              {this.props.fallbackTitle || 'Đã xảy ra sự cố hiển thị'}
            </h2>
            
            <p className="text-sm text-gray-600 leading-relaxed">
              Dữ liệu của quán (đơn hàng, menu, khách hàng) vẫn an toàn tuyệt đối trong bộ nhớ.
            </p>

            {this.state.error && (
              <div className="bg-stone-50 p-3 rounded-xl border border-stone-200 text-left overflow-auto max-h-36 text-xs font-mono text-red-700">
                <p className="font-bold">{this.state.error.name}: {this.state.error.message}</p>
                {this.state.error.stack && (
                  <p className="text-[10px] text-gray-500 mt-1 whitespace-pre-wrap">
                    {this.state.error.stack.split('\n').slice(0, 4).join('\n')}
                  </p>
                )}
              </div>
            )}

            <button
              onClick={this.handleReset}
              className="w-full py-2.5 bg-[var(--brand)] hover:bg-emerald-950 text-white font-bold rounded-xl text-sm transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
            >
              <RefreshCw size={16} /> Tải lại ứng dụng
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
export default ErrorBoundary;
