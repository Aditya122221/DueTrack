import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import { Contact, Transaction, TransactionType } from '../types';

const cleanPhoneDigits = (phone?: string) => (phone || '').replace(/[^0-9+]/g, '');

const digitsOnlyPhone = (phone?: string) => (phone || '').replace(/[^0-9]/g, '');

const formatMessageAmount = (value: number): string => {
  const abs = Math.abs(value);
  const formatted = Number.isInteger(abs)
    ? abs.toLocaleString('en-IN')
    : abs.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `-${formatted}`;
  return formatted;
};

const formatEntryDate = (date: Date = new Date()): string =>
  date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export const generateEntryMessage = ({
  type,
  amount,
  currencyLabel = 'Rs',
  netBalance = 0,
  senderName,
  date,
}: {
  type: TransactionType;
  amount: number;
  currencyLabel?: string;
  netBalance?: number;
  senderName?: string;
  date?: Date | string;
}): string => {
  const entryDate = date ? new Date(date) : new Date();
  // GAVE increases what they owe (+), GOT reduces it / you owe (-)
  const signedEntry = type === 'GAVE' ? amount : -amount;
  const name = senderName?.trim() || 'DueTrack';

  return `Hi, Entry added for ${currencyLabel} ${formatMessageAmount(signedEntry)} on ${formatEntryDate(entryDate)}. Total dues : ${currencyLabel} ${formatMessageAmount(netBalance)}.\n\nThank you\n${name}`;
};
export const openWhatsAppWithMessage = async (phone: string | undefined, text: string) => {
  const cleanPhone = digitsOnlyPhone(phone);
  const encoded = encodeURIComponent(text);
  const appUrl = cleanPhone
    ? `whatsapp://send?phone=${cleanPhone}&text=${encoded}`
    : `whatsapp://send?text=${encoded}`;
  const webUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;

  try {
    await Linking.openURL(appUrl);
  } catch {
    await Linking.openURL(webUrl);
  }
};

export const openSmsWithMessage = async (phone: string | undefined, text: string) => {
  const cleanPhone = cleanPhoneDigits(phone);
  const encoded = encodeURIComponent(text);
  // iOS uses `&body=`, Android uses `?body=`
  const url = Platform.select({
    ios: cleanPhone ? `sms:${cleanPhone}&body=${encoded}` : `sms:&body=${encoded}`,
    default: cleanPhone ? `sms:${cleanPhone}?body=${encoded}` : `sms:?body=${encoded}`,
  }) as string;

  await Linking.openURL(url);
};

async function logoDataUri(): Promise<string> {
  const asset = Asset.fromModule(require('../../assets/logo.png'));
  if (!asset.localUri) {
    await asset.downloadAsync();
  }
  const uri = asset.localUri ?? asset.uri;
  if (!uri) return '';
  if (uri.startsWith('data:')) return uri;

  const fetchable =
    uri.startsWith('http://') ||
    uri.startsWith('https://') ||
    uri.startsWith('blob:') ||
    uri.startsWith('/');

  if (fetchable) {
    const absolute =
      uri.startsWith('/') && typeof window !== 'undefined'
        ? `${window.location.origin}${uri}`
        : uri;
    const response = await fetch(absolute);
    const blob = await response.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return `data:image/png;base64,${base64}`;
}

export const generateReminderMessage = (
  contact: Contact,
  currencySymbol: string
): string => {
  const net = contact.net_balance || 0;
  if (net > 0) {
    return `Hello ${contact.name},\n\nThis is a polite reminder from DueTrack regarding the pending balance of ${currencySymbol}${net.toLocaleString('en-IN')}.\n\nPlease let me know when you can settle this.\n\nThank you!`;
  } else if (net < 0) {
    return `Hello ${contact.name},\n\nAccording to my DueTrack records, I owe you ${currencySymbol}${Math.abs(net).toLocaleString('en-IN')}. Please share your payment details/UPI so I can clear it.\n\nThank you!`;
  }
  return `Hello ${contact.name},\n\nAll accounts between us are fully settled on DueTrack.\n\nThank you!`;
};

export const sendReminderViaWhatsApp = async (
  contact: Contact,
  currencySymbol: string
) => {
  const text = generateReminderMessage(contact, currencySymbol);
  await openWhatsAppWithMessage(contact.phone, text);
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatMoney = (value: number, currencySymbol: string): string =>
  `${currencySymbol}${Math.abs(value).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  })}`;

const formatSignedMoney = (value: number, currencySymbol: string): string => {
  if (value > 0) return `+${formatMoney(value, currencySymbol)}`;
  if (value < 0) return `-${formatMoney(value, currencySymbol)}`;
  return formatMoney(0, currencySymbol);
};

/** jsPDF core fonts are WinAnsi — map common currency glyphs to ASCII. */
const pdfCurrencyLabel = (symbol: string): string => {
  if (symbol === '₹') return 'Rs';
  if (symbol === '€') return 'EUR';
  if (symbol === '£') return 'GBP';
  if (symbol === '$') return 'USD';
  if (symbol === 'د.إ') return 'AED';
  const ascii = symbol.replace(/[^\x20-\x7E]/g, '').trim();
  return ascii || 'Rs';
};

const toPdfText = (value: string): string =>
  value
    .replace(/₹/g, 'Rs ')
    .replace(/€/g, 'EUR ')
    .replace(/£/g, 'GBP ')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\s+/g, ' ')
    .trim();

const sanitizeFilename = (value: string): string =>
  value
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 64) || 'contact';

type PdfRgb = { r: number; g: number; b: number };

const wrapPdfText = (
  text: string,
  font: { widthOfTextAtSize: (value: string, size: number) => number },
  size: number,
  maxWidth: number
): string[] => {
  const words = toPdfText(text).split(' ').filter(Boolean);
  if (!words.length) return ['-'];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const next = `${current} ${words[i]}`;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
};

const downloadLedgerPdfInBrowser = async (
  contact: Contact,
  transactions: Transaction[],
  currencySymbol: string
): Promise<void> => {
  if (typeof document === 'undefined') {
    throw new Error('PDF download is unavailable in this environment.');
  }

  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const currency = pdfCurrencyLabel(currencySymbol);
  const money = (value: number) =>
    `${currency} ${Math.abs(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  const net = contact.net_balance || 0;
  const totalGave = contact.total_gave || 0;
  const totalGot = contact.total_got || 0;
  const statusLabel =
    net > 0
      ? `Pending to Receive: ${money(net)}`
      : net < 0
        ? `Pending to Pay: ${money(net)}`
        : 'Account Fully Settled';

  const chronological = [...transactions].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  let running = 0;
  const rows = chronological.map((t, index) => {
    const isGave = t.type === 'GAVE';
    const amount = Number(t.amount) || 0;
    running += isGave ? amount : -amount;
    const dateObj = new Date(t.date);
    const dateLabel = `${dateObj.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })} ${dateObj.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    const note = toPdfText(
      t.note?.trim() || (isGave ? 'Money given' : 'Payment received')
    );
    const category = toPdfText(t.category?.trim() || '-');
    const dueDate = t.due_date
      ? new Date(t.due_date).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : '-';
    const balanceLabel =
      running === 0
        ? 'Settled'
        : running > 0
          ? `Owed to you ${money(running)}`
          : `You owe ${money(running)}`;

    return {
      index: String(index + 1),
      dateLabel,
      details: `${note} | Category: ${category}`,
      type: isGave ? 'YOU GAVE' : 'YOU GOT',
      typeColor: isGave
        ? ({ r: 0.86, g: 0.15, b: 0.15 } satisfies PdfRgb)
        : ({ r: 0.09, g: 0.64, b: 0.29 } satisfies PdfRgb),
      amount: `${isGave ? '+' : '-'}${money(amount)}`,
      dueDate,
      balanceLabel,
    };
  });

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 842; // A4 landscape
  const pageHeight = 595;
  const marginX = 36;
  const bottomMargin = 36;
  const colWidths = [28, 100, 210, 70, 90, 70, 140];
  const colXs = colWidths.reduce<number[]>((acc, width, i) => {
    acc.push(i === 0 ? marginX : acc[i - 1] + colWidths[i - 1]);
    return acc;
  }, []);
  const headers = ['#', 'Date & Time', 'Details', 'Type', 'Amount', 'Due Date', 'Balance After'];
  const lineHeight = 11;
  const cellPad = 4;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 40;

  const ensureSpace = (needed: number) => {
    if (y - needed >= bottomMargin) return;
    page = pdfDoc.addPage([pageWidth, pageHeight]);
    y = pageHeight - 40;
    drawTableHeader();
  };

  const drawTableHeader = () => {
    ensureSpace(24);
    page.drawRectangle({
      x: marginX,
      y: y - 18,
      width: pageWidth - marginX * 2,
      height: 20,
      color: rgb(0.96, 0.97, 0.98),
    });
    headers.forEach((header, i) => {
      page.drawText(header, {
        x: colXs[i] + cellPad,
        y: y - 12,
        size: 8,
        font: fontBold,
        color: rgb(0.42, 0.45, 0.5),
      });
    });
    y -= 24;
  };

  page.drawText('DueTrack Statement', {
    x: marginX,
    y,
    size: 16,
    font: fontBold,
    color: rgb(0.07, 0.09, 0.15),
  });
  const statementDate = `Statement Date: ${new Date().toLocaleDateString('en-US', {
    dateStyle: 'medium',
  })}`;
  page.drawText(statementDate, {
    x: pageWidth - marginX - font.widthOfTextAtSize(statementDate, 10),
    y,
    size: 10,
    font,
    color: rgb(0.42, 0.45, 0.5),
  });
  y -= 16;
  page.drawText('Private Debt & Ledger Statement', {
    x: marginX,
    y,
    size: 10,
    font,
    color: rgb(0.42, 0.45, 0.5),
  });
  y -= 24;

  page.drawText(toPdfText(contact.name), {
    x: marginX,
    y,
    size: 13,
    font: fontBold,
    color: rgb(0.07, 0.09, 0.15),
  });
  page.drawText(statusLabel, {
    x: pageWidth - marginX - fontBold.widthOfTextAtSize(statusLabel, 10),
    y,
    size: 10,
    font: fontBold,
    color: rgb(0.31, 0.27, 0.9),
  });
  y -= 14;
  page.drawText(
    contact.phone ? `Phone: ${toPdfText(contact.phone)}` : 'No phone on file',
    {
      x: marginX,
      y,
      size: 10,
      font,
      color: rgb(0.35, 0.35, 0.4),
    }
  );
  y -= 14;
  if (contact.notes?.trim()) {
    page.drawText(`Notes: ${toPdfText(contact.notes.trim())}`, {
      x: marginX,
      y,
      size: 10,
      font,
      color: rgb(0.35, 0.35, 0.4),
    });
    y -= 14;
  }

  page.drawText(`Total Gave: ${money(totalGave)}`, {
    x: marginX,
    y,
    size: 10,
    font: fontBold,
    color: rgb(0.86, 0.15, 0.15),
  });
  page.drawText(`Total Got: ${money(totalGot)}`, {
    x: marginX + 180,
    y,
    size: 10,
    font: fontBold,
    color: rgb(0.09, 0.64, 0.29),
  });
  page.drawText(`Net: ${net > 0 ? '+' : net < 0 ? '-' : ''}${money(net)}`, {
    x: marginX + 360,
    y,
    size: 10,
    font: fontBold,
    color: rgb(0.07, 0.09, 0.15),
  });
  y -= 22;

  page.drawText(`All Entries (${chronological.length})`, {
    x: marginX,
    y,
    size: 11,
    font: fontBold,
    color: rgb(0.07, 0.09, 0.15),
  });
  y -= 16;

  drawTableHeader();

  const bodyRows =
    rows.length > 0
      ? rows
      : [
          {
            index: '-',
            dateLabel: '-',
            details: 'No entries recorded for this contact yet.',
            type: '-',
            typeColor: { r: 0.42, g: 0.45, b: 0.5 } satisfies PdfRgb,
            amount: '-',
            dueDate: '-',
            balanceLabel: '-',
          },
        ];

  bodyRows.forEach((row) => {
    const cells = [
      [row.index],
      wrapPdfText(row.dateLabel, font, 8, colWidths[1] - cellPad * 2),
      wrapPdfText(row.details, font, 8, colWidths[2] - cellPad * 2),
      [row.type],
      [row.amount],
      [row.dueDate],
      wrapPdfText(row.balanceLabel, font, 8, colWidths[6] - cellPad * 2),
    ];
    const rowLines = Math.max(...cells.map((c) => c.length), 1);
    const rowHeight = rowLines * lineHeight + cellPad * 2;
    ensureSpace(rowHeight + 2);

    page.drawLine({
      start: { x: marginX, y },
      end: { x: pageWidth - marginX, y },
      thickness: 0.5,
      color: rgb(0.9, 0.91, 0.92),
    });

    cells.forEach((lines, colIndex) => {
      const color =
        colIndex === 3
          ? rgb(row.typeColor.r, row.typeColor.g, row.typeColor.b)
          : colIndex === 4
            ? rgb(row.typeColor.r, row.typeColor.g, row.typeColor.b)
            : rgb(0.17, 0.2, 0.25);
      lines.forEach((line, lineIndex) => {
        page.drawText(line, {
          x: colXs[colIndex] + cellPad,
          y: y - cellPad - 8 - lineIndex * lineHeight,
          size: 8,
          font: colIndex === 3 || colIndex === 4 ? fontBold : font,
          color,
        });
      });
    });

    y -= rowHeight;
  });

  const filename = `DueTrack-${sanitizeFilename(contact.name)}.pdf`;
  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([Uint8Array.from(pdfBytes)], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};

export type LedgerPdfExportResult = 'downloaded' | 'shared';

export const exportLedgerPdf = async (
  contact: Contact,
  transactions: Transaction[],
  currencySymbol: string
): Promise<LedgerPdfExportResult> => {
  // expo-print ignores custom HTML on web — generate and download a real PDF file.
  if (Platform.OS === 'web') {
    try {
      await downloadLedgerPdfInBrowser(contact, transactions, currencySymbol);
      return 'downloaded';
    } catch (error) {
      console.warn('Failed to export statement:', error);
      throw error instanceof Error ? error : new Error('Failed to export statement');
    }
  }

  const net = contact.net_balance || 0;
  const totalGave = contact.total_gave || 0;
  const totalGot = contact.total_got || 0;
  const statusLabel =
    net > 0
      ? `Pending to Receive: ${formatMoney(net, currencySymbol)}`
      : net < 0
        ? `Pending to Pay: ${formatMoney(net, currencySymbol)}`
        : 'Account Fully Settled';

  const chronological = [...transactions].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  let running = 0;
  const rowsHtml = chronological
    .map((t, index) => {
      const isGave = t.type === 'GAVE';
      const amount = Number(t.amount) || 0;
      running += isGave ? amount : -amount;
      const dateObj = new Date(t.date);
      const formattedDate = dateObj.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      const formattedTime = dateObj.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const dueDate = t.due_date
        ? new Date(t.due_date).toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })
        : '—';
      const color = isGave ? '#DC2626' : '#16A34A';
      const typeLabel = isGave ? 'YOU GAVE' : 'YOU GOT';
      const note = escapeHtml(
        t.note?.trim() || (isGave ? 'Money given' : 'Payment received')
      );
      const category = escapeHtml(t.category?.trim() || '—');
      const balanceColor =
        running > 0 ? '#DC2626' : running < 0 ? '#16A34A' : '#6B7280';
      const balanceLabel =
        running === 0
          ? 'Settled'
          : running > 0
            ? `Owed to you ${formatMoney(running, currencySymbol)}`
            : `You owe ${formatMoney(running, currencySymbol)}`;

      return `
        <tr style="border-bottom: 1px solid #E5E7EB;">
          <td style="padding: 10px 8px; font-size: 12px; color: #6B7280; vertical-align: top;">${index + 1}</td>
          <td style="padding: 10px 8px; font-size: 12px; color: #374151; vertical-align: top; white-space: nowrap;">
            <div>${formattedDate}</div>
            <div style="color: #9CA3AF; margin-top: 2px;">${formattedTime}</div>
          </td>
          <td style="padding: 10px 8px; font-size: 12px; color: #111827; vertical-align: top;">
            <div>${note}</div>
            <div style="color: #9CA3AF; margin-top: 2px;">Category: ${category}</div>
          </td>
          <td style="padding: 10px 8px; font-size: 11px; font-weight: 600; vertical-align: top;">
            <span style="background: ${isGave ? 'rgba(220,38,38,0.10)' : 'rgba(22,163,74,0.10)'}; color: ${color}; padding: 4px 8px; border-radius: 4px;">
              ${typeLabel}
            </span>
          </td>
          <td style="padding: 10px 8px; font-size: 13px; font-weight: 700; text-align: right; color: ${color}; vertical-align: top; white-space: nowrap;">
            ${isGave ? '+' : '-'}${formatMoney(amount, currencySymbol)}
          </td>
          <td style="padding: 10px 8px; font-size: 12px; color: #6B7280; vertical-align: top; white-space: nowrap;">${dueDate}</td>
          <td style="padding: 10px 8px; font-size: 12px; font-weight: 600; text-align: right; color: ${balanceColor}; vertical-align: top;">
            ${balanceLabel}
          </td>
        </tr>
      `;
    })
    .join('');

  const emptyRowsHtml = `
    <tr>
      <td colspan="7" style="padding: 24px 8px; text-align: center; color: #6B7280; font-size: 13px;">
        No entries recorded for this contact yet.
      </td>
    </tr>
  `;

  const logoSrc = await logoDataUri();
  const safeName = escapeHtml(contact.name);
  const safePhone = contact.phone ? escapeHtml(contact.phone) : '';
  const safeNotes = contact.notes?.trim() ? escapeHtml(contact.notes.trim()) : '';

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>DueTrack Statement - ${safeName}</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&display=swap');
          @page { margin: 18mm 14mm; }
          body {
            font-family: 'Manrope', -apple-system, sans-serif;
            background-color: #F8FAFC;
            color: #111827;
            margin: 0;
            padding: 28px;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 2px solid #111827;
            padding-bottom: 18px;
            margin-bottom: 20px;
          }
          .logo {
            width: 52px;
            height: 52px;
            object-fit: contain;
          }
          .tagline {
            font-size: 11px;
            color: #6B7280;
            text-transform: uppercase;
            letter-spacing: 1px;
            margin-top: 4px;
          }
          .card {
            background-color: #FFFFFF;
            border: 1px solid #E5E7EB;
            border-radius: 12px;
            padding: 18px;
            margin-bottom: 18px;
          }
          .summary-grid {
            display: flex;
            gap: 12px;
            margin-top: 14px;
          }
          .summary-item {
            flex: 1;
            background: #F8FAFC;
            border: 1px solid #E5E7EB;
            border-radius: 10px;
            padding: 10px 12px;
          }
          .summary-label {
            font-size: 10px;
            color: #6B7280;
            text-transform: uppercase;
            letter-spacing: 0.6px;
          }
          .summary-value {
            font-size: 15px;
            font-weight: 700;
            margin-top: 4px;
          }
          .balance-badge {
            display: inline-block;
            background-color: #EEF2FF;
            border: 1px solid #4F46E5;
            color: #4F46E5;
            padding: 6px 14px;
            border-radius: 20px;
            font-weight: 600;
            font-size: 13px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 8px;
            background: #FFFFFF;
            border: 1px solid #E5E7EB;
            border-radius: 12px;
            overflow: hidden;
          }
          th {
            text-align: left;
            padding: 10px 8px;
            font-size: 10px;
            color: #6B7280;
            text-transform: uppercase;
            letter-spacing: 0.7px;
            border-bottom: 1px solid #E5E7EB;
            background: #F9FAFB;
          }
          .footer {
            margin-top: 28px;
            text-align: center;
            font-size: 11px;
            color: #6B7280;
            border-top: 1px solid #E5E7EB;
            padding-top: 14px;
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <img class="logo" src="${logoSrc}" alt="" />
            <div class="tagline">Private Debt & Ledger Statement</div>
          </div>
          <div style="text-align: right;">
            <div style="font-size: 12px; color: #6B7280;">Statement Date</div>
            <div style="font-size: 14px; font-weight: 600;">${new Date().toLocaleDateString('en-US', { dateStyle: 'medium' })}</div>
          </div>
        </div>

        <div class="card">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;">
            <div>
              <div style="font-size: 12px; color: #6B7280; text-transform: uppercase;">Account Holder</div>
              <div style="font-size: 20px; font-weight: 700; margin-top: 4px; color: #111827;">${safeName}</div>
              <div style="font-size: 13px; color: #6B7280; margin-top: 2px;">
                ${safePhone ? `Phone: ${safePhone}` : 'No phone on file'}
              </div>
              ${safeNotes ? `<div style="font-size: 12px; color: #6B7280; margin-top: 6px;">Notes: ${safeNotes}</div>` : ''}
            </div>
            <div class="balance-badge">${statusLabel}</div>
          </div>
          <div class="summary-grid">
            <div class="summary-item">
              <div class="summary-label">Total Gave</div>
              <div class="summary-value" style="color: #DC2626;">${formatMoney(totalGave, currencySymbol)}</div>
            </div>
            <div class="summary-item">
              <div class="summary-label">Total Got</div>
              <div class="summary-value" style="color: #16A34A;">${formatMoney(totalGot, currencySymbol)}</div>
            </div>
            <div class="summary-item">
              <div class="summary-label">Net Balance</div>
              <div class="summary-value" style="color: ${net > 0 ? '#DC2626' : net < 0 ? '#16A34A' : '#6B7280'};">
                ${formatSignedMoney(net, currencySymbol)}
              </div>
            </div>
          </div>
        </div>

        <div style="font-size: 13px; font-weight: 600; color: #111827; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px;">
          All Entries (${chronological.length})
        </div>

        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Date & Time</th>
              <th>Details</th>
              <th>Type</th>
              <th style="text-align: right;">Amount</th>
              <th>Due Date</th>
              <th style="text-align: right;">Balance After</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || emptyRowsHtml}
          </tbody>
        </table>

        <div class="footer">
          Generated via DueTrack · ${chronological.length} entr${chronological.length === 1 ? 'y' : 'ies'}
        </div>
      </body>
    </html>
  `;

  try {
    const { uri } = await Print.printToFileAsync({ html });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        UTI: 'com.adobe.pdf',
        mimeType: 'application/pdf',
        dialogTitle: `DueTrack Statement - ${contact.name}`,
      });
      return 'shared';
    }

    throw new Error('Sharing is unavailable on this device.');
  } catch (error) {
    console.warn('Failed to export statement:', error);
    throw error instanceof Error ? error : new Error('Failed to export statement');
  }
};

