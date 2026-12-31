import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '页面遇到了一点问题',
    };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      if (friendly.includes('Missing or insufficient permissions')) {
        friendly = '当前账号暂无访问该数据的权限，请重新登录后重试。';
      } else if (friendly.includes('Quota exceeded')) {
        friendly = '云端数据库今日免费额度已用完，请明日再试或升级配额。';
      }
      return (
        <div className="min-h-screen bg-[#F7F8F6] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-[#E4E8E2] rounded-2xl p-6 text-center">
            <h1 className="text-lg font-semibold text-[#17201C] mb-2">家流水暂时遇到问题</h1>
            <p className="text-sm text-[#5D6963] leading-relaxed mb-5 break-words">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1F6E54] text-white text-sm font-medium hover:bg-[#185742] transition-colors cursor-pointer"
            >
              刷新页面重试
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
