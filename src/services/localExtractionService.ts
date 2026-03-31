import Tesseract from 'tesseract.js';
import * as pdfjsLib from 'pdfjs-dist';

// 使用国内镜像 CDN (npm.elemecdn.com) 以确保在中国无需 VPN 也能正常加载
const CDN_BASE = 'https://npm.elemecdn.com';

// 设置 PDF.js Worker 路径
// 针对中国环境优化的 CDN 列表
const PDF_WORKER_CDNS = [
  `https://npm.elemecdn.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`,
  `https://fastly.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`,
  `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`
];

let currentWorkerIdx = 0;
pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_CDNS[currentWorkerIdx];

/**
 * 尝试加载 Worker，如果失败则切换 CDN
 */
async function ensureWorkerLoaded() {
  try {
    const resp = await fetch(pdfjsLib.GlobalWorkerOptions.workerSrc, { method: 'HEAD' });
    if (!resp.ok) throw new Error('Worker not found');
  } catch (e) {
    currentWorkerIdx++;
    if (currentWorkerIdx < PDF_WORKER_CDNS.length) {
      console.warn(`PDF Worker 加载失败，正在尝试备选 CDN: ${PDF_WORKER_CDNS[currentWorkerIdx]}`);
      pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_CDNS[currentWorkerIdx];
      await ensureWorkerLoaded(); // 递归尝试
    } else {
      console.error("所有 PDF Worker CDN 均加载失败，请检查网络连接。");
    }
  }
}

ensureWorkerLoaded();

export interface InvoiceData {
  invoiceNumber: string;
  date: string;
  sellerName: string;
  buyerName: string;
  totalAmount: number;
  taxAmount: number;
  rawText?: string; // 添加原始文本用于调试
  items: {
    description: string;
    quantity: number;
    unitPrice: number;
    amount: number;
  }[];
}

/**
 * 将 PDF 转换为图片（仅处理第一页）
 */
async function pdfToImage(fileUrl: string): Promise<string> {
  try {
    await ensureWorkerLoaded(); // 确保 Worker 已尝试加载
    const loadingTask = pdfjsLib.getDocument(fileUrl);
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);
    
    const viewport = page.getViewport({ scale: 3.0 }); // 进一步提高缩放倍数以增强 OCR 准确度
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    
    if (!context) throw new Error('无法创建 Canvas 上下文');
    
    canvas.height = viewport.height;
    canvas.width = viewport.width;
    
    await (page as any).render({
      canvasContext: context,
      viewport: viewport,
      canvas: canvas
    }).promise;
    
    return canvas.toDataURL('image/png');
  } catch (error: any) {
    console.error("PDF 转换失败:", error);
    if (error.message.includes('worker')) {
      throw new Error("PDF 解析引擎加载失败。请尝试刷新页面，或检查您的网络是否可以访问 CDN。");
    }
    throw new Error(`PDF 转换失败: ${error.message}`);
  }
}

/**
 * 完全在本地运行的识别逻辑，不连接任何 AI
 */
export async function extractInvoiceDataLocally(fileUrl: string, isPdf: boolean = false): Promise<InvoiceData> {
  console.log("正在启动本地识别引擎...");
  
  let targetUrl = fileUrl;
  
  if (isPdf) {
    console.log("正在转换 PDF 为图片...");
    targetUrl = await pdfToImage(fileUrl);
  }
  
  // 1. 使用本地 Tesseract 引擎识别文字
  // 针对中国环境深度优化的 CDN 配置
  const tesseractConfig = {
    workerPath: `https://npm.elemecdn.com/tesseract.js@5.1.0/dist/worker.min.js`,
    corePath: `https://npm.elemecdn.com/tesseract.js-core@5.1.0/tesseract-core-simd.wasm.js`,
    langPath: `https://npm.elemecdn.com/tessdata@4.0.0_best`, // 使用国内镜像加载语言包
    gzip: true, // 启用压缩以加快下载
    logger: (m: any) => console.log(m.status, Math.round(m.progress * 100) + "%")
  };

  let result;
  try {
    // 优先使用 chi_sim (简体中文) + eng (英文)
    result = await Tesseract.recognize(targetUrl, 'chi_sim+eng', tesseractConfig);
  } catch (e) {
    console.warn("主 CDN 加载失败，尝试备选 jsdelivr...");
    const fallbackConfig = {
      workerPath: `https://fastly.jsdelivr.net/npm/tesseract.js@5.1.0/dist/worker.min.js`,
      corePath: `https://fastly.jsdelivr.net/npm/tesseract.js-core@5.1.0/tesseract-core-simd.wasm.js`,
      langPath: `https://fastly.jsdelivr.net/gh/naptha/tessdata@4.0.0_best`,
      logger: (m: any) => console.log(m.status, Math.round(m.progress * 100) + "%")
    };
    result = await Tesseract.recognize(targetUrl, 'chi_sim+eng', fallbackConfig);
  }

  const { data: { text } } = result;

  console.log("识别到的原始文字:", text);

  // 2. 使用正则表达式在本地提取关键信息
  // 预处理文本：移除空格以便更好匹配，但保留换行符用于行匹配
  const cleanText = text.replace(/[ \t]+/g, '');
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);

  // --- 发票号码提取 ---
  const invoiceNumberMatch = 
    text.match(/(?:发票号码|发票代码|No|NO|机器编号|号码)[:：\s]*(\d+)/i) || 
    cleanText.match(/(?:发票号码|发票代码|No|NO|机器编号|号码)[:：](\d+)/i) ||
    text.match(/(\d{8,20})/); // 兜底：匹配 8-20 位连续数字

  // 发票代码提取
  const invoiceCodeMatch = 
    text.match(/(?:发票代码)[:：\s]*(\d+)/) ||
    cleanText.match(/(?:发票代码)[:：](\d+)/);

  let finalInvoiceNumber = invoiceNumberMatch ? invoiceNumberMatch[1] : "未识别";
  if (invoiceCodeMatch && finalInvoiceNumber !== "未识别" && !finalInvoiceNumber.includes(invoiceCodeMatch[1])) {
    finalInvoiceNumber = `${invoiceCodeMatch[1]}-${finalInvoiceNumber}`;
  }

  // --- 日期提取 ---
  const dateMatch = 
    text.match(/(?:开票日期|日期|Date|Time)[:：\s]*([\d\-\/年.月.日]+)/i) ||
    text.match(/(\d{4}[年\-\/]\d{1,2}[月\-\/]\d{1,2}日?)/) ||
    text.match(/(\d{8})/); // 兜底

  // --- 金额提取 (合计/总计/价税合计) ---
  // 优先匹配“价税合计(小写)”后面的金额
  const amountMatch = 
    text.match(/(?:价税合计|合计|总计|小写|Amount|Total)[:：\s]*[¥￥]?([\d,.]+)/i) ||
    cleanText.match(/(?:价税合计|合计|总计|小写|总额)[:：][¥￥]?([\d,.]+)/i) ||
    text.match(/[¥￥]([\d,.]+)/) ||
    text.match(/(\d+\.\d{2})/);

  // --- 销售方提取 ---
  // 逻辑：寻找“名称”关键字，且其上方或下方有“销售方”字样
  let sellerName = "未识别";
  const sellerKeywords = ["销售方", "销货单位", "Seller"];
  const nameKeywords = ["名称", "Name"];
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (sellerKeywords.some(k => line.includes(k))) {
      // 检查当前行或后续 3 行是否有“名称”
      for (let j = i; j < Math.min(i + 4, lines.length); j++) {
        const nameLine = lines[j];
        if (nameKeywords.some(k => nameLine.includes(k))) {
          const match = nameLine.match(/(?:名称|Name)[:：\s]*([^\s\n]+)/i);
          if (match) {
            sellerName = match[1].trim();
            break;
          }
        }
      }
      if (sellerName !== "未识别") break;
    }
  }

  // 兜底：匹配常见的公司结尾
  if (sellerName === "未识别") {
    const companyMatch = text.match(/([^\s\n：:]{4,}(?:有限公司|有限责任公司|公司|中心|店|部|厂|馆|场|局|厅|院|所|站|库|处|队|组|室|办|委|会))/);
    if (companyMatch) sellerName = companyMatch[1].trim();
  }

  // --- 购买方提取 ---
  let buyerName = "未识别";
  const buyerKeywords = ["购买方", "购货单位", "Buyer"];
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (buyerKeywords.some(k => line.includes(k))) {
      for (let j = i; j < Math.min(i + 4, lines.length); j++) {
        const nameLine = lines[j];
        if (nameKeywords.some(k => nameLine.includes(k))) {
          const match = nameLine.match(/(?:名称|Name)[:：\s]*([^\s\n]+)/i);
          if (match) {
            buyerName = match[1].trim();
            break;
          }
        }
      }
      if (buyerName !== "未识别") break;
    }
  }

  // --- 税额提取 ---
  const taxMatch = 
    text.match(/(?:税额|Tax|VAT)[:：\s]*[¥￥]?([\d,.]+)/i) ||
    cleanText.match(/(?:税额|增值税)[:：][¥￥]?([\d,.]+)/i);

  const totalAmount = amountMatch ? (parseFloat(amountMatch[1].replace(/,/g, '')) || 0) : 0;
  const taxAmount = taxMatch ? (parseFloat(taxMatch[1].replace(/,/g, '')) || 0) : 0;

  return {
    invoiceNumber: finalInvoiceNumber,
    date: dateMatch ? dateMatch[1] : "未识别",
    sellerName: sellerName,
    buyerName: buyerName,
    totalAmount: totalAmount,
    taxAmount: taxAmount,
    rawText: text, // 保存原始识别文本
    items: [
      {
        description: "本地识别明细",
        quantity: 1,
        unitPrice: totalAmount,
        amount: totalAmount
      }
    ]
  };
}
