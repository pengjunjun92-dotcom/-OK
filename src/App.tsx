import React, { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { 
  Upload, 
  FileText, 
  Download, 
  Loader2, 
  X, 
  CheckCircle2, 
  AlertCircle,
  Table as TableIcon,
  Plus,
  Search,
  BarChart3,
  HelpCircle,
  Terminal,
  Copy,
  ExternalLink,
  Trash2,
  ShieldCheck,
  WifiOff
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'motion/react';
import { extractInvoiceDataLocally, InvoiceData } from './services/localExtractionService';
import { cn } from './lib/utils';

export default function App() {
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<(InvoiceData & { fileName: string })[]>(() => {
    const saved = localStorage.getItem('invoice_history');
    return saved ? JSON.parse(saved) : [];
  });
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCopyTooltip, setShowCopyTooltip] = useState(false);
  const [viewingRawText, setViewingRawText] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showDeployGuide, setShowDeployGuide] = useState(false);
  const [showDataMgmt, setShowDataMgmt] = useState(false);

  // Statistics
  const stats = React.useMemo(() => {
    return {
      totalCount: results.length,
      totalAmount: results.reduce((sum, res) => sum + (res.totalAmount || 0), 0),
      totalTax: results.reduce((sum, res) => sum + (res.taxAmount || 0), 0)
    };
  }, [results]);

  // Filtered Results
  const filteredResults = React.useMemo(() => {
    if (!searchTerm) return results;
    const term = searchTerm.toLowerCase();
    return results.filter(res => 
      res.invoiceNumber.toLowerCase().includes(term) ||
      res.sellerName.toLowerCase().includes(term) ||
      res.buyerName.toLowerCase().includes(term) ||
      res.fileName.toLowerCase().includes(term)
    );
  }, [results, searchTerm]);

  // Save results to local storage whenever they change
  React.useEffect(() => {
    localStorage.setItem('invoice_history', JSON.stringify(results));
  }, [results]);

  const clearAllData = () => {
    if (confirm('确定要清空所有识别历史吗？此操作不可恢复。')) {
      setResults([]);
      localStorage.removeItem('invoice_history');
    }
  };

  const exportAllDataJSON = () => {
    const dataStr = JSON.stringify(results, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `发票助手备份_${new Date().toLocaleDateString()}.json`;
    link.click();
  };

  const importDataJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const imported = JSON.parse(event.target?.result as string);
        if (Array.isArray(imported)) {
          setResults(prev => [...imported, ...prev]);
          alert('导入成功！');
        }
      } catch (err) {
        alert('导入失败，请检查文件格式。');
      }
    };
    reader.readAsText(file);
  };

  const copyAppLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setShowCopyTooltip(true);
    setTimeout(() => setShowCopyTooltip(false), 2000);
  };

  const onDrop = useCallback((acceptedFiles: File[]) => {
    setFiles(prev => [...prev, ...acceptedFiles]);
    setError(null);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/*': ['.jpeg', '.jpg', '.png'],
      'application/pdf': ['.pdf']
    }
  } as any);

  const exportToCSV = () => {
    if (results.length === 0) return;
    
    const headers = ['文件名', '发票号码', '日期', '销售方', '购买方', '合计金额', '税额'];
    const rows = results.map(res => [
      res.fileName,
      res.invoiceNumber,
      res.date,
      res.sellerName,
      res.buyerName,
      res.totalAmount,
      res.taxAmount
    ]);
    
    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');
    
    const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `发票导出_${new Date().toLocaleDateString()}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const removeFile = (index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
  };

  const removeResult = (index: number) => {
    if (confirm('确定要删除这条记录吗？')) {
      setResults(prev => prev.filter((_, i) => i !== index));
    }
  };

  const processInvoices = async () => {
    if (files.length === 0) return;
    
    setIsProcessing(true);
    setError(null);
    const newResults: (InvoiceData & { fileName: string })[] = [];

    try {
      for (const file of files) {
        const isPdf = file.type === 'application/pdf';
        
        // Create a local object URL for the file
        const fileUrl = URL.createObjectURL(file);
        try {
          const data = await extractInvoiceDataLocally(fileUrl, isPdf);
          newResults.push({ ...data, fileName: file.name });
        } finally {
          URL.revokeObjectURL(fileUrl); // Clean up
        }
      }
      setResults(prev => [...newResults, ...prev]); // Put new results at the top
      setFiles([]);
    } catch (err: any) {
      console.error("Local Process Error:", err);
      setError(err?.message || '本地识别失败，请确保图片清晰。');
    } finally {
      setIsProcessing(false);
    }
  };

  const exportToExcel = () => {
    if (results.length === 0) return;

    const exportData = results.flatMap(res => 
      res.items.map(item => ({
        '文件名': res.fileName,
        '发票号码': res.invoiceNumber,
        '日期': res.date,
        '销售方': res.sellerName,
        '购买方': res.buyerName,
        '总金额': res.totalAmount,
        '税额': res.taxAmount,
        '项目描述': item.description,
        '数量': item.quantity,
        '单价': item.unitPrice,
        '金额': item.amount
      }))
    );

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "发票数据");
    XLSX.writeFile(wb, `发票提取结果_${new Date().toLocaleDateString()}.xlsx`);
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#111827] font-sans selection:bg-blue-100">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 p-2 rounded-lg shadow-lg shadow-blue-100">
              <FileText className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-gray-900">智能发票识别助手</h1>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="flex items-center gap-1 text-[9px] text-green-600 font-bold bg-green-50 px-1.5 py-0.5 rounded border border-green-100">
                  <ShieldCheck className="w-2.5 h-2.5" /> 100% 本地 (无登录)
                </span>
                <span className="flex items-center gap-1 text-[9px] text-blue-600 font-bold bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">
                  <WifiOff className="w-2.5 h-2.5" /> 离线可用 (国内加速)
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowDataMgmt(true)}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 text-gray-600 hover:bg-gray-100 rounded-lg text-xs font-medium transition-all"
            >
              <TableIcon className="w-3.5 h-3.5" />
              数据管理
            </button>
            <button
              onClick={() => setShowDeployGuide(true)}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 text-blue-600 hover:bg-blue-50 rounded-lg text-xs font-medium transition-all"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              离线使用指南
            </button>
            <div className="h-4 w-px bg-gray-200 mx-1 hidden sm:block" />
            <div className="relative">
              <button
                onClick={copyAppLink}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-gray-600 hover:bg-gray-100 rounded-lg text-xs font-medium transition-all"
              >
                <Plus className="w-3.5 h-3.5 rotate-45" />
                分享
              </button>
              <AnimatePresence>
                {showCopyTooltip && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 bg-gray-800 text-white text-[10px] px-2 py-1 rounded whitespace-nowrap"
                  >
                    链接已复制！
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            {results.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  onClick={exportToCSV}
                  className="inline-flex items-center gap-2 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-xs font-medium transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  onClick={exportToExcel}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-full text-xs font-bold transition-all shadow-sm hover:shadow-md"
                >
                  <Download className="w-3.5 h-3.5" />
                  Excel
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Stats Dashboard */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm flex items-center gap-4">
            <div className="bg-blue-50 p-3 rounded-xl">
              <FileText className="w-6 h-6 text-blue-600" />
            </div>
            <div>
              <p className="text-xs font-medium text-gray-400 uppercase tracking-wider">已识别发票</p>
              <p className="text-2xl font-bold text-gray-900">{stats.totalCount} <span className="text-xs font-normal text-gray-400">张</span></p>
            </div>
          </div>
          <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm flex items-center gap-4">
            <div className="bg-green-50 p-3 rounded-xl">
              <BarChart3 className="w-6 h-6 text-green-600" />
            </div>
            <div>
              <p className="text-xs font-medium text-gray-400 uppercase tracking-wider">总金额 (含税)</p>
              <p className="text-2xl font-bold text-gray-900">¥{stats.totalAmount.toLocaleString()} <span className="text-xs font-normal text-gray-400">元</span></p>
            </div>
          </div>
          <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm flex items-center gap-4">
            <div className="bg-orange-50 p-3 rounded-xl">
              <AlertCircle className="w-6 h-6 text-orange-600" />
            </div>
            <div>
              <p className="text-xs font-medium text-gray-400 uppercase tracking-wider">预估税额</p>
              <p className="text-2xl font-bold text-gray-900">¥{stats.totalTax.toLocaleString()} <span className="text-xs font-normal text-gray-400">元</span></p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left Column: Upload & Queue */}
          <div className="lg:col-span-4 space-y-6">
            <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">上传发票</h2>
              <div 
                {...getRootProps()} 
                className={cn(
                  "border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center transition-all cursor-pointer",
                  isDragActive ? "border-blue-500 bg-blue-50" : "border-gray-300 hover:border-blue-400 hover:bg-gray-50"
                )}
              >
                <input {...getInputProps()} />
                <div className="bg-blue-100 p-3 rounded-full mb-4">
                  <Upload className="w-6 h-6 text-blue-600" />
                </div>
                <p className="text-sm font-medium text-center">
                  {isDragActive ? "松开以上传文件" : "点击或拖拽发票文件至此"}
                </p>
                <p className="text-xs text-gray-400 mt-2">支持 JPG, PNG, PDF</p>
              </div>

              {files.length > 0 && (
                <div className="mt-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium">待处理队列 ({files.length})</h3>
                    <button 
                      onClick={() => setFiles([])}
                      className="text-xs text-red-500 hover:underline"
                    >
                      清空
                    </button>
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                    {files.map((file, idx) => (
                      <motion.div 
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        key={`${file.name}-${idx}`}
                        className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-100 group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
                          <span className="text-xs font-medium truncate">{file.name}</span>
                        </div>
                        <button 
                          onClick={() => removeFile(idx)}
                          className="p-1 opacity-0 group-hover:opacity-100 hover:bg-gray-200 rounded transition-all"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </motion.div>
                    ))}
                  </div>
                  <button
                    onClick={processInvoices}
                    disabled={isProcessing}
                    className="w-full mt-4 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white rounded-xl font-semibold transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-100"
                  >
                    {isProcessing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        正在提取中...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        开始提取内容
                      </>
                    )}
                  </button>
                </div>
              )}

              {error && (
                <div className="mt-4 p-3 bg-red-50 border border-red-100 rounded-lg flex items-start gap-2 text-red-600">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <p className="text-xs font-medium">{error}</p>
                </div>
              )}
            </section>

            <section className="bg-green-600 rounded-2xl p-6 text-white shadow-xl shadow-green-200">
              <h3 className="font-bold text-lg mb-2">本地模式说明</h3>
              <ul className="text-sm space-y-2 opacity-90">
                <li className="flex gap-2">
                  <span className="font-bold">•</span>
                  <span>无需联网，所有识别均在您的电脑上完成</span>
                </li>
                <li className="flex gap-2">
                  <span className="font-bold">•</span>
                  <span>不使用 AI，保护您的发票隐私</span>
                </li>
                <li className="flex gap-2">
                  <span className="font-bold">•</span>
                  <span>识别速度取决于您的电脑性能</span>
                </li>
              </ul>
            </section>
          </div>

          {/* Right Column: Results Table */}
          <div className="lg:col-span-8">
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden min-h-[600px] flex flex-col">
              <div className="px-6 py-4 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gray-50/50">
                <div className="flex items-center gap-2">
                  <TableIcon className="w-4 h-4 text-gray-500" />
                  <h2 className="text-sm font-semibold text-gray-700">识别历史记录</h2>
                </div>
                
                <div className="flex items-center gap-3">
                  <button 
                    onClick={exportToCSV}
                    disabled={results.length === 0}
                    className="flex items-center gap-2 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Download className="w-3.5 h-3.5" /> 导出 CSV
                  </button>
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input 
                      type="text"
                      placeholder="搜索发票号/销售方/购买方..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-9 pr-4 py-1.5 bg-white border border-gray-200 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none w-full md:w-64"
                    />
                  </div>
                  <div className="h-4 w-px bg-gray-200 mx-1" />
                  <div className="flex items-center gap-4">
                    <span className="text-xs font-medium text-gray-400 whitespace-nowrap">
                      共 {filteredResults.length} 条
                    </span>
                    {results.length > 0 && (
                      <button 
                        onClick={() => {
                          if(confirm('确定要清空所有提取记录吗？')) setResults([]);
                        }}
                        className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="清空历史"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-auto">
                {filteredResults.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-gray-400 p-12">
                    <div className="bg-gray-50 p-6 rounded-full mb-4">
                      <TableIcon className="w-12 h-12 opacity-20" />
                    </div>
                    <p className="text-sm font-medium">
                      {searchTerm ? "未找到匹配的结果" : "暂无数据，请先上传并处理发票"}
                    </p>
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-gray-50 sticky top-0 z-10">
                      <tr>
                        <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-100">发票号码</th>
                        <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-100">日期</th>
                        <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-100">销售方</th>
                        <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-100 text-right">总金额</th>
                        <th className="px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-100 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      <AnimatePresence mode="popLayout">
                        {filteredResults.map((res, i) => (
                          <motion.tr 
                            layout
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            key={`${res.invoiceNumber}-${i}`}
                            className="hover:bg-blue-50/30 transition-colors group"
                          >
                            <td className={cn("px-4 py-4 text-sm font-mono font-medium", res.invoiceNumber === '未识别' ? 'text-red-500' : 'text-blue-600')}>{res.invoiceNumber}</td>
                            <td className={cn("px-4 py-4 text-sm", res.date === '未识别' ? 'text-red-400 italic' : 'text-gray-600')}>{res.date}</td>
                            <td className={cn("px-4 py-4 text-sm max-w-[200px] truncate", res.sellerName === '未识别' ? 'text-red-400 italic' : 'text-gray-600')} title={res.sellerName}>{res.sellerName}</td>
                            <td className="px-4 py-4 text-sm font-bold text-gray-900 text-right">¥{res.totalAmount?.toLocaleString()}</td>
                            <td className="px-4 py-4 text-sm text-right">
                              <div className="flex items-center justify-end gap-3">
                                <button 
                                  onClick={() => setViewingRawText(res.rawText || "无原始文本")}
                                  className="text-xs text-blue-500 hover:underline"
                                >
                                  查看原文
                                </button>
                                <button 
                                  onClick={() => removeResult(i)}
                                  className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                                  title="删除此条"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </motion.tr>
                        ))}
                      </AnimatePresence>
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>

        </div>
      </main>

      {/* Footer */}
      <footer className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 border-t border-gray-200 text-center">
        <p className="text-xs text-gray-400">© 2026 本地发票处理工具 · 100% 离线运行</p>
      </footer>

      {/* Raw Text Modal */}
      <AnimatePresence>
        {viewingRawText && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setViewingRawText(null)}
              className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                <h3 className="font-bold text-gray-900">识别到的原始文本</h3>
                <button 
                  onClick={() => setViewingRawText(null)}
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-auto p-6">
                <pre className="text-xs font-mono text-gray-700 bg-gray-50 p-4 rounded-xl whitespace-pre-wrap break-all">
                  {viewingRawText}
                </pre>
              </div>
              <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(viewingRawText);
                    alert('已复制到剪贴板');
                  }}
                  className="px-4 py-2 text-sm font-medium text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                >
                  复制文本
                </button>
                <button
                  onClick={() => setViewingRawText(null)}
                  className="px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-lg hover:bg-gray-800 transition-colors"
                >
                  关闭
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Data Management Modal */}
      <AnimatePresence>
        {showDataMgmt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowDataMgmt(false)}
              className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                <h3 className="font-bold text-gray-900">数据管理</h3>
                <button onClick={() => setShowDataMgmt(false)} className="p-2 hover:bg-gray-100 rounded-full">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                <div className="flex flex-col gap-3">
                  <button
                    onClick={exportAllDataJSON}
                    className="flex items-center justify-between w-full px-4 py-3 bg-gray-50 hover:bg-gray-100 rounded-xl transition-colors group"
                  >
                    <div className="flex items-center gap-3">
                      <Download className="w-5 h-5 text-blue-600" />
                      <div className="text-left">
                        <p className="text-sm font-bold text-gray-900">备份所有数据</p>
                        <p className="text-[10px] text-gray-500">导出为 JSON 文件进行备份</p>
                      </div>
                    </div>
                    <Plus className="w-4 h-4 text-gray-400 group-hover:text-blue-600" />
                  </button>

                  <label className="flex items-center justify-between w-full px-4 py-3 bg-gray-50 hover:bg-gray-100 rounded-xl transition-colors group cursor-pointer">
                    <div className="flex items-center gap-3">
                      <Plus className="w-5 h-5 text-green-600" />
                      <div className="text-left">
                        <p className="text-sm font-bold text-gray-900">导入备份数据</p>
                        <p className="text-[10px] text-gray-500">从 JSON 文件恢复历史记录</p>
                      </div>
                    </div>
                    <input type="file" accept=".json" onChange={importDataJSON} className="hidden" />
                    <Plus className="w-4 h-4 text-gray-400 group-hover:text-green-600" />
                  </label>

                  <button
                    onClick={clearAllData}
                    className="flex items-center justify-between w-full px-4 py-3 bg-red-50 hover:bg-red-100 rounded-xl transition-colors group"
                  >
                    <div className="flex items-center gap-3">
                      <Trash2 className="w-5 h-5 text-red-600" />
                      <div className="text-left">
                        <p className="text-sm font-bold text-red-600">清空所有数据</p>
                        <p className="text-[10px] text-red-500">永久删除所有本地识别历史</p>
                      </div>
                    </div>
                  </button>
                </div>
              </div>
              <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex justify-end">
                <button
                  onClick={() => setShowDataMgmt(false)}
                  className="px-4 py-2 bg-white border border-gray-200 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors"
                >
                  关闭
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Local Deployment Guide Modal */}
      <AnimatePresence>
        {showDeployGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowDeployGuide(false)}
              className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-blue-600 text-white">
                <div className="flex items-center gap-2">
                  <Terminal className="w-5 h-5" />
                  <h3 className="font-bold">如何彻底摆脱 VPN 和 Google 登录?</h3>
                </div>
                <button 
                  onClick={() => setShowDeployGuide(false)}
                  className="p-2 hover:bg-white/10 rounded-full transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-auto p-8 space-y-6">
                <div className="p-4 bg-blue-50 rounded-xl border border-blue-100 text-blue-800 text-sm">
                  <p className="font-bold mb-1">💡 为什么现在需要登录?</p>
                  <p>当前的预览链接托管在 Google 的私有测试环境，为了安全必须验证身份。要实现 100% 离线且无需登录，您需要将代码下载到本地运行。</p>
                </div>

                <section>
                  <h4 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
                    <span className="bg-gray-900 text-white w-5 h-5 rounded-full flex items-center justify-center text-[10px]">1</span>
                    导出项目代码
                  </h4>
                  <p className="text-sm text-gray-600 mb-2">点击 AI Studio 界面右上角的 <strong>Settings (齿轮)</strong> 或 <strong>Export</strong> 按钮，选择 <strong>Download as ZIP</strong>。</p>
                </section>

                <section>
                  <h4 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
                    <span className="bg-gray-900 text-white w-5 h-5 rounded-full flex items-center justify-center text-[10px]">2</span>
                    本地环境准备
                  </h4>
                  <p className="text-sm text-gray-600 mb-2">确保您的电脑安装了 <a href="https://nodejs.org" target="_blank" className="text-blue-600 underline">Node.js</a>。解压 ZIP 文件并进入文件夹。</p>
                </section>

                <section>
                  <h4 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
                    <span className="bg-gray-900 text-white w-5 h-5 rounded-full flex items-center justify-center text-[10px]">3</span>
                    运行命令 (国内加速)
                  </h4>
                  <div className="bg-gray-900 rounded-xl p-4 font-mono text-xs text-gray-300 space-y-2">
                    <div className="flex justify-between items-center">
                      <span># 安装依赖 (使用淘宝镜像)</span>
                      <button onClick={() => navigator.clipboard.writeText('npm install --registry=https://registry.npmmirror.com')} className="hover:text-white"><Copy className="w-3 h-3" /></button>
                    </div>
                    <div className="text-blue-400">npm install --registry=https://registry.npmmirror.com</div>
                    <div className="flex justify-between items-center mt-4">
                      <span># 启动本地服务</span>
                      <button onClick={() => navigator.clipboard.writeText('npm run dev')} className="hover:text-white"><Copy className="w-3 h-3" /></button>
                    </div>
                    <div className="text-green-400">npm run dev</div>
                  </div>
                </section>

                <section className="p-4 bg-green-50 rounded-xl border border-green-100 text-green-800 text-sm">
                  <p className="font-bold mb-1">✅ 成功！</p>
                  <p>现在打开浏览器访问 <strong>http://localhost:3000</strong>。从此以后，您在任何地方使用都不再需要 VPN，也不需要登录 Google 账号。</p>
                </section>

                <section className="p-4 bg-purple-50 rounded-xl border border-purple-100 text-purple-800 text-sm">
                  <p className="font-bold mb-1">📱 安装为桌面软件 (PWA)</p>
                  <p>在 Chrome 或 Edge 浏览器地址栏右侧，点击<strong>“安装”图标</strong>（或菜单中的“安装发票助手”）。安装后，您可以直接从桌面启动，拥有独立窗口，体验与普通软件完全一致。</p>
                </section>
              </div>
              <div className="px-6 py-4 border-t border-gray-100 flex justify-end">
                <button
                  onClick={() => setShowDeployGuide(false)}
                  className="px-6 py-2 bg-gray-900 text-white text-sm font-medium rounded-lg hover:bg-gray-800 transition-colors"
                >
                  我明白了
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
