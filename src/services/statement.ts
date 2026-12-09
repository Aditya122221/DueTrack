import * as FileSystem from 'expo-file-system/legacy';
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

/** Standard PDF fonts are WinAnsi — map common currency glyphs to ASCII. */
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

const buildLedgerPdf = async (
  contact: Contact,
  transactions: Transaction[],
  currencySymbol: string
): Promise<{ filename: string; base64: string }> => {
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

  return {
    filename: `DueTrack-${sanitizeFilename(contact.name)}.pdf`,
    base64: await pdfDoc.saveAsBase64({ dataUri: false }),
  };
};

const downloadPdfInBrowser = (base64: string, filename: string) => {
  if (typeof document === 'undefined') {
    throw new Error('PDF download is unavailable in this environment.');
  }

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};

const isShareDismissed = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /cancel|dismiss|did not share|sharing.*abort/i.test(message);
};

const sharePdfOnDevice = async (
  base64: string,
  filename: string,
  contactName: string
): Promise<'shared' | 'dismissed'> => {
  const directory = FileSystem.cacheDirectory;
  if (!directory) {
    throw new Error('File storage is unavailable on this device.');
  }
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is unavailable on this device.');
  }

  const fileUri = `${directory}${filename}`;
  await FileSystem.writeAsStringAsync(fileUri, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });

  try {
    await Sharing.shareAsync(fileUri, {
      UTI: 'com.adobe.pdf',
      mimeType: 'application/pdf',
      dialogTitle: `DueTrack Statement - ${contactName}`,
    });
    return 'shared';
  } catch (error) {
    if (isShareDismissed(error)) return 'dismissed';
    throw error;
  }
};

export type LedgerPdfExportResult = 'downloaded' | 'shared' | 'dismissed';

export const exportLedgerPdf = async (
  contact: Contact,
  transactions: Transaction[],
  currencySymbol: string
): Promise<LedgerPdfExportResult> => {
  try {
    const { filename, base64 } = await buildLedgerPdf(
      contact,
      transactions,
      currencySymbol
    );

    if (Platform.OS === 'web') {
      downloadPdfInBrowser(base64, filename);
      return 'downloaded';
    }

    return await sharePdfOnDevice(base64, filename, contact.name);
  } catch (error) {
    console.warn('Failed to export statement:', error);
    throw error instanceof Error ? error : new Error('Failed to export statement');
  }
};

