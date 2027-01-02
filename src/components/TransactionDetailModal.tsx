import React from 'react';
import { Calendar, FileText, Pencil, Tag, User, Wallet, X } from 'lucide-react';
import { HouseholdSettings, TransactionRecord } from '../types';
import { SOURCE_LABELS } from '../constants';
import { getReimburseMeta } from '../lib/categories';
import { extractCounterpartyFromNote } from '../lib/counterpartyMemory';
import { formatLedgerNoteWithFlow, formatMoney, formatShortDate } from '../lib/format';
import { CategoryIcon } from './CategoryIcon';

interface TransactionDetailModalProps {
  transaction: TransactionRecord | null;
  settings: HouseholdSettings;
  onClose: () => void;
  onEdit: (tx: TransactionRecord) => void;
}

export const TransactionDetailModal: React.FC<TransactionDetailModalProps> = ({
  transaction,
  settings,
  onClose,
  onEdit,
}) => {
  if (!transaction) return null;

  const cp = extractCounterpartyFromNote(transaction.note);
  const fullNote = formatLedgerNoteWithFlow(transaction);
  const reimburseMeta =
    transaction.reimburseStatus && transaction.reimburseStatus !== 'none'
      ? getReimburseMeta(transaction.reimburseStatus)
      : null;

  const typeLabel =
    transaction.type === 'income'
      ? '收入'
      : transaction.type === 'expense'
        ? '支出'
        : '内部转账';

  const amountPrefix =
    transaction.type === 'transfer' ? '⇄ ' : transaction.type === 'income' ? '+' : '-';

  const amountColor =
    transaction.type === 'transfer'
      ? 'text-[#1D4ED8]'
      : transaction.type === 'income'
        ? 'text-[#146546]'
        : 'text-[#16211C]';

  const flowHeading =
    transaction.type === 'income'
      ? '资金来源 / 寄款方与详情'
      : transaction.type === 'expense'
        ? '资金去向 / 收款方与详情'
        : '转账说明与详情';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0E1E17]/45 backdrop-blur-[2px] sm:items-center"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] overflow-hidden rounded-t-3xl border border-[#CBD8D1] bg-[#F4F7F5] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#DCE5E0] bg-white px-5 py-3.5">
          <div>
            <h2 className="text-[16px] font-bold text-[#1A2B23]">单笔流水详情</h2>
            <p className="text-[11px] text-[#667870]">只看这一笔的来源去向与备注，点击内容可进入修改</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭详情"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EFF4F1] text-[#4C5F56] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 pb-5 space-y-3.5 max-h-[82vh] overflow-y-auto">
          {/* Clickable Single-Record Detail Card: tap anywhere on card to edit */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => onEdit(transaction)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onEdit(transaction);
              }
            }}
            className="w-full text-left rounded-2xl border border-[#CBD8D1] bg-white p-4 shadow-xs hover:border-[#1B6B50] transition-colors space-y-3.5 cursor-pointer"
          >
            {/* Hero Title + Amount */}
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#EDF1EC]">
              <div className="flex items-center gap-3 min-w-0">
                <CategoryIcon category={transaction.category} size="md" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-base font-bold text-[#16211C] truncate">{transaction.title}</p>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10.5px] font-semibold ${
                        transaction.type === 'income'
                          ? 'bg-[#E3F3EA] text-[#146546]'
                          : transaction.type === 'transfer'
                            ? 'bg-[#E7F1FE] text-[#1D4ED8]'
                            : 'bg-[#F1F4F1] text-[#3E4944]'
                      }`}
                    >
                      {typeLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[#5D6963] mt-0.5">
                    {transaction.category}
                    {transaction.subCategory ? ` · ${transaction.subCategory}` : ''}
                  </p>
                </div>
              </div>
              <span className={`text-xl font-extrabold tabular-nums whitespace-nowrap shrink-0 ${amountColor}`}>
                {amountPrefix}
                {formatMoney(transaction.amount, settings.hideAmounts)}
              </span>
            </div>

            {/* Counterparty & Complete Note (Untruncated) */}
            <div className="rounded-xl bg-[#F5F9F6] border border-[#DCE8E1] p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#146546] inline-flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5" />
                  {flowHeading}
                </span>
                <span className="text-[10.5px] text-[#5D6963]">点击此卡片可修改</span>
              </div>
              {cp && (
                <p className="text-sm font-bold text-[#16211C]">
                  {transaction.type === 'income' ? '来源单位/付款人：' : '对方单位/商户：'}
                  {cp}
                </p>
              )}
              <p className="text-xs text-[#33413A] leading-relaxed whitespace-pre-wrap break-words">
                {fullNote ||
                  (transaction.source === 'sms'
                    ? '银行短信仅通知了金额，未附带对方单位；如已知来源或用途，点下方可补充备注。'
                    : '暂无详细备注，点击即可补充寄款人、事由或消费说明。')}
              </p>
            </div>

            {/* Detailed Attributes */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-[#F8FAF8] border border-[#E5EBE6] px-3 py-2">
                <p className="text-[11px] text-[#667870] inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  记账日期
                </p>
                <p className="font-semibold text-[#16211C] mt-0.5 tabular-nums">
                  {formatShortDate(transaction.date, true)}
                </p>
              </div>
              <div className="rounded-xl bg-[#F8FAF8] border border-[#E5EBE6] px-3 py-2">
                <p className="text-[11px] text-[#667870] inline-flex items-center gap-1">
                  <User className="w-3 h-3" />
                  记账成员
                </p>
                <p className="font-semibold text-[#16211C] mt-0.5 truncate">{transaction.member}</p>
              </div>
              <div className="rounded-xl bg-[#F8FAF8] border border-[#E5EBE6] px-3 py-2">
                <p className="text-[11px] text-[#667870] inline-flex items-center gap-1">
                  <Wallet className="w-3 h-3" />
                  账本与属性
                </p>
                <p className="font-semibold text-[#16211C] mt-0.5 truncate">
                  {transaction.ledger} ·{' '}
                  {transaction.type === 'transfer'
                    ? '不计收支'
                    : transaction.scope === 'public'
                      ? '家庭共同'
                      : '个人自用'}
                </p>
              </div>
              <div className="rounded-xl bg-[#F8FAF8] border border-[#E5EBE6] px-3 py-2">
                <p className="text-[11px] text-[#667870] inline-flex items-center gap-1">
                  <Tag className="w-3 h-3" />
                  记录来源
                </p>
                <p className="font-semibold text-[#16211C] mt-0.5 truncate">
                  {SOURCE_LABELS[transaction.source] || transaction.source}
                </p>
              </div>
            </div>

            {(reimburseMeta || (transaction.tags && transaction.tags.length > 0)) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {reimburseMeta && (
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${reimburseMeta.tone}`}
                  >
                    {reimburseMeta.shortLabel}
                  </span>
                )}
                {transaction.tags?.map((tg) => (
                  <span
                    key={tg}
                    className="px-2 py-0.5 rounded-md bg-[#EBF3EE] border border-[#C5DDD0] text-[11px] font-medium text-[#146546]"
                  >
                    #{tg}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 rounded-xl border border-[#CBD6CE] bg-white text-sm font-medium text-[#33403A] cursor-pointer"
            >
              关闭
            </button>
            <button
              type="button"
              onClick={() => onEdit(transaction)}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#1B6B50] text-white text-sm font-semibold hover:bg-[#14533E] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
              修改这笔记录
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
