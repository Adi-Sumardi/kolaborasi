'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { kpiV2API, userAPI, jobdeskAPI } from '@/lib/api';
import { GRADES, POINT_RULES, SP_THRESHOLD, WATCH_THRESHOLD, kpiBreakdown } from '@/lib/kpi-rules';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  TrendingUp, Clock, CheckCircle2, AlertCircle, BarChart3,
  ChevronLeft, ChevronRight, Users, Building2, AlertTriangle, FileWarning, Target, Printer, Download, Eye, Edit
} from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

// Escape teks sebelum disisipkan ke HTML laporan cetak (document.write) — nama
// karyawan/klien tidak boleh bisa menyisipkan tag/script ke jendela cetak.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export default function KPIPageV2({ user }) {
  const [kpiData, setKpiData] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [activeTab, setActiveTab] = useState('overview');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [clientGroupFilter, setClientGroupFilter] = useState('all');
  const [adminClientGroupFilter, setAdminClientGroupFilter] = useState('all');

  // Employee Detail View State
  const [selectedEmployeeKpi, setSelectedEmployeeKpi] = useState(null);
  const [showEmployeeDetail, setShowEmployeeDetail] = useState(false);
  const [showAdjustmentModal, setShowAdjustmentModal] = useState(false);
  const [adjustmentForm, setAdjustmentForm] = useState({
    jobdeskId: null,
    jobdeskTitle: '',
    clientName: '',
    adminPointAdjustment: 0,
    adminAdjustmentReason: ''
  });

  useEffect(() => {
    loadData();
  }, [selectedMonth, selectedYear]);

  const loadData = async () => {
    try {
      setLoading(true);
      const params = { month: selectedMonth, year: selectedYear };

      const [kpiRes, summaryRes] = await Promise.all([
        kpiV2API.getData(params),
        user.role !== 'karyawan' ? kpiV2API.getSummary(params) : Promise.resolve({ summary: null })
      ]);

      setKpiData(kpiRes.kpiData || []);
      setSummary(summaryRes.summary);
    } catch (error) {
      console.error('Failed to load KPI data:', error);
      toast.error('Gagal memuat data KPI');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAdjustment = async () => {
    try {
      await jobdeskAPI.updateAdjustment(adjustmentForm.jobdeskId, {
        adminPointAdjustment: parseInt(adjustmentForm.adminPointAdjustment) || 0,
        adminAdjustmentReason: adjustmentForm.adminAdjustmentReason
      });
      toast.success('Revisi poin berhasil disimpan');
      setShowAdjustmentModal(false);
      
      // Reload data to reflect changes
      await loadData();
      
      // Update selectedEmployeeKpi manually to avoid closing the modal
      if (selectedEmployeeKpi) {
        // Find the updated KPI data for this user
        // Note: loadData sets kpiData, but because setKpiData is async, 
        // we might need to fetch directly or just close the modal.
        // Easiest is to close detail modal and let them click Eye again, OR
        // fetch single user KPI. Since loadData is called, let's just close the detail modal
        // or re-find it from the new kpiData.
        setShowEmployeeDetail(false); 
        toast.info('Silakan buka ulang detail karyawan untuk melihat perubahan');
      }
    } catch (error) {
      console.error('Failed to update adjustment:', error);
      toast.error('Gagal menyimpan revisi poin');
    }
  };

  const goToPrevMonth = () => {
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear(selectedYear - 1);
    } else {
      setSelectedMonth(selectedMonth - 1);
    }
  };

  const goToNextMonth = () => {
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear(selectedYear + 1);
    } else {
      setSelectedMonth(selectedMonth + 1);
    }
  };

  const getGradeColor = (grade) => {
    switch (grade) {
      case 'A': return 'bg-green-100 text-green-800 border-green-300';
      case 'B': return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'C': return 'bg-yellow-100 text-yellow-800 border-yellow-300';
      case 'D': return 'bg-orange-100 text-orange-800 border-orange-300';
      case 'E': return 'bg-red-100 text-red-800 border-red-300';
      default: return 'bg-gray-100 text-gray-800 border-gray-300';
    }
  };

  const getKpiColor = (score) => {
    if (score >= 90) return 'text-green-600';
    if (score >= 80) return 'text-blue-600';
    if (score >= 70) return 'text-yellow-600';
    if (score >= 60) return 'text-orange-600';
    return 'text-red-600';
  };

  // Angka ringkasan dihitung dari data KPI yang tampil. Endpoint summary lama
  // membaca tabel tax_periods yang kosong sehingga selalu menampilkan 0.
  const teamStats = {
    activeEmployees: kpiData.filter((k) => k.totalJobdesks > 0).length,
    clients: kpiData.reduce((s, k) => s + (k.totalClients || 0), 0),
    warnings: summary?.issues?.warningLetters ?? kpiData.reduce((s, k) => s + (k.totalWarnings || 0), 0),
    sp2dk: summary?.issues?.sp2dkNotices ?? 0,
  };

  const getGradeFullDescription = (grade) => {
    switch (grade) {
      case 'A': return 'A: 90-100 (Sangat Baik)';
      case 'B': return 'B: 80-89 (Baik)';
      case 'C': return 'C: 70-79 (Cukup)';
      case 'D': return 'D: 60-69 (Kurang)';
      case 'E': return 'E: <60 (Sangat Kurang)';
      default: return '-';
    }
  };

  const generatePdfReport = () => {
    setIsGeneratingPdf(true);

    const getGradeText = (grade) => {
      switch (grade) {
        case 'A': return 'Sangat Baik';
        case 'B': return 'Baik';
        case 'C': return 'Cukup';
        case 'D': return 'Kurang';
        case 'E': return 'Sangat Kurang';
        default: return '-';
      }
    };

    const getGradeColorPdf = (grade) => {
      switch (grade) {
        case 'A': return '#16a34a';
        case 'B': return '#2563eb';
        case 'C': return '#ca8a04';
        case 'D': return '#ea580c';
        case 'E': return '#dc2626';
        default: return '#6b7280';
      }
    };

    const tableRows = kpiData.map(kpi => `
      <tr>
        <td>${esc(kpi.userName)}</td>
        <td>${esc(kpi.divisionName || '-')}</td>
        <td style="text-align: center;">${kpi.totalClients}</td>
        ${kpi.totalJobdesks > 0
          ? `<td style="text-align: center;">${kpi.kpiHasilKinerja}</td><td style="text-align: center;">${kpi.kpiEfektivitasWaktu}%</td><td style="text-align: center; font-weight: bold;">${kpi.overallKpi}</td>`
          : '<td colspan="3" style="text-align: center; color: #666;">Belum ada pekerjaan selesai</td>'}
        <td style="text-align: center; color: ${getGradeColorPdf(kpi.grade)}; font-weight: bold;">${kpi.grade}</td>
        <td style="text-align: center;">${kpi.spLevel > 0 ? 'Kandidat SP' : getGradeText(kpi.grade)}</td>
      </tr>
    `).join('');

    const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Laporan KPI - ${MONTHS[selectedMonth - 1]} ${selectedYear}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: Arial, sans-serif; padding: 20px; }
          .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #333; padding-bottom: 20px; }
          .header h1 { font-size: 24px; margin-bottom: 5px; }
          .header p { font-size: 14px; color: #666; }
          .period { font-size: 18px; font-weight: bold; margin: 10px 0; }
          .summary { display: flex; justify-content: space-around; margin-bottom: 30px; padding: 15px; background: #f3f4f6; border-radius: 8px; }
          .summary-item { text-align: center; }
          .summary-item .value { font-size: 24px; font-weight: bold; }
          .summary-item .label { font-size: 12px; color: #666; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
          th, td { border: 1px solid #ddd; padding: 10px; text-align: left; font-size: 12px; }
          th { background: #f3f4f6; font-weight: bold; }
          tr:nth-child(even) { background: #f9fafb; }
          .legend { margin-top: 20px; padding: 15px; background: #f3f4f6; border-radius: 8px; }
          .legend h4 { margin-bottom: 10px; }
          .legend-items { display: flex; gap: 15px; flex-wrap: wrap; }
          .legend-item { font-size: 11px; }
          .footer { margin-top: 30px; text-align: center; font-size: 11px; color: #666; border-top: 1px solid #ddd; padding-top: 15px; }
          @media print {
            body { padding: 0; }
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>LAPORAN KPI PAJAK</h1>
          <p>Kolaborasi - Tax Management System</p>
          <div class="period">${MONTHS[selectedMonth - 1]} ${selectedYear}</div>
        </div>

        ${summary ? `
        <div class="summary">
          <div class="summary-item">
            <div class="value">${teamStats.activeEmployees}</div>
            <div class="label">Karyawan dengan pekerjaan selesai</div>
          </div>
          <div class="summary-item">
            <div class="value">${teamStats.clients}</div>
            <div class="label">Klien ditangani</div>
          </div>
          <div class="summary-item">
            <div class="value" style="color: #ea580c;">${summary.issues?.warningLetters || 0}</div>
            <div class="label">Surat Teguran</div>
          </div>
          <div class="summary-item">
            <div class="value" style="color: #dc2626;">${summary.issues?.sp2dkNotices || 0}</div>
            <div class="label">SP2DK</div>
          </div>
        </div>
        ` : ''}

        <table>
          <thead>
            <tr>
              <th>Karyawan</th>
              <th>Divisi</th>
              <th style="text-align: center;">Klien</th>
              <th style="text-align: center;">Hasil Kinerja</th>
              <th style="text-align: center;">Tepat Waktu (info)</th>
              <th style="text-align: center;">KPI Total</th>
              <th style="text-align: center;">Grade</th>
              <th style="text-align: center;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows}
          </tbody>
        </table>

        <div class="legend">
          <h4>Keterangan Grade</h4>
          <div class="legend-items">
            <div class="legend-item"><strong style="color: #16a34a;">A:</strong> 90-100 (Sangat Baik)</div>
            <div class="legend-item"><strong style="color: #2563eb;">B:</strong> 80-89 (Baik)</div>
            <div class="legend-item"><strong style="color: #ca8a04;">C:</strong> 70-79 (Cukup)</div>
            <div class="legend-item"><strong style="color: #ea580c;">D:</strong> 60-69 (Kurang)</div>
            <div class="legend-item"><strong style="color: #dc2626;">E:</strong> &lt;60 (Sangat Kurang)</div>
          </div>
        </div>

        <div class="footer">
          Dicetak pada: ${new Date().toLocaleDateString('id-ID', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
          })}
        </div>
      </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    printWindow.document.write(printContent);
    printWindow.document.close();

    printWindow.onload = () => {
      printWindow.print();
      setIsGeneratingPdf(false);
    };
  };

  const generateIndividualPdf = (kpi) => {
    const getGradeText = (grade) => {
      switch (grade) {
        case 'A': return 'Sangat Baik';
        case 'B': return 'Baik';
        case 'C': return 'Cukup';
        case 'D': return 'Kurang';
        case 'E': return 'Sangat Kurang';
        default: return '-';
      }
    };

    const getGradeColorPdf = (grade) => {
      switch (grade) {
        case 'A': return '#16a34a';
        case 'B': return '#2563eb';
        case 'C': return '#ca8a04';
        case 'D': return '#ea580c';
        case 'E': return '#dc2626';
        default: return '#6b7280';
      }
    };

    const clientListHtml = kpi.jobdeskPoints && kpi.jobdeskPoints.length > 0 
      ? `
        <div class="detail-section">
          <h3>Daftar Klien (PT) yang Ditangani</h3>
          <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px;">
            ${Array.from(new Set(kpi.jobdeskPoints.map(jp => jp.clientName).filter(Boolean)))
              .sort()
              .map(clientName => `<span style="background: #e5e7eb; padding: 4px 8px; border-radius: 4px; font-size: 12px; color: #374151;">${esc(clientName)}</span>`)
              .join('')}
          </div>
        </div>
      `
      : '';

    const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>KPI ${esc(kpi.userName)} - ${MONTHS[selectedMonth - 1]} ${selectedYear}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: Arial, sans-serif; padding: 30px; }
          .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #333; padding-bottom: 20px; }
          .header h1 { font-size: 24px; margin-bottom: 5px; }
          .header p { font-size: 14px; color: #666; }
          .period { font-size: 16px; font-weight: bold; margin: 10px 0; }
          .employee-info { background: #f3f4f6; padding: 15px; border-radius: 8px; margin-bottom: 20px; }
          .employee-info h2 { font-size: 20px; margin-bottom: 10px; }
          .employee-info p { font-size: 14px; color: #666; margin: 5px 0; }
          .kpi-cards { display: flex; gap: 20px; margin-bottom: 30px; flex-wrap: wrap; }
          .kpi-card { flex: 1; min-width: 150px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 15px; text-align: center; }
          .kpi-card .value { font-size: 36px; font-weight: bold; }
          .kpi-card .label { font-size: 12px; color: #666; margin-top: 5px; }
          .grade-badge { display: inline-block; padding: 5px 15px; border-radius: 20px; font-weight: bold; font-size: 14px; }
          .detail-section { margin-bottom: 25px; }
          .detail-section h3 { font-size: 16px; margin-bottom: 10px; padding-bottom: 5px; border-bottom: 1px solid #ddd; }
          .detail-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #f0f0f0; }
          .detail-row:last-child { border-bottom: none; }
          .detail-label { color: #666; }
          .detail-value { font-weight: bold; }
          .status-section { margin-top: 20px; padding: 15px; border-radius: 8px; }
          .status-good { background: #dcfce7; border: 1px solid #86efac; }
          .status-warning { background: #fef3c7; border: 1px solid #fcd34d; }
          .status-danger { background: #fee2e2; border: 1px solid #fca5a5; }
          .footer { margin-top: 40px; text-align: center; font-size: 11px; color: #666; border-top: 1px solid #ddd; padding-top: 15px; }
          @media print {
            body { padding: 15px; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>LAPORAN KPI INDIVIDUAL</h1>
          <p>Kolaborasi - Tax Management System</p>
          <div class="period">${MONTHS[selectedMonth - 1]} ${selectedYear}</div>
        </div>

        <div class="employee-info">
          <h2>${esc(kpi.userName)}</h2>
          <p>Email: ${esc(kpi.userEmail)}</p>
          <p>Divisi: ${esc(kpi.divisionName || '-')}</p>
          <p>Total Klien Ditangani: ${kpi.totalClients}</p>
        </div>

        <div class="kpi-cards">
          <div class="kpi-card">
            <div class="value" style="color: ${getGradeColorPdf(kpi.grade)}">${kpi.overallKpi}</div>
            <div class="label">KPI Total</div>
            <div class="grade-badge" style="background: ${getGradeColorPdf(kpi.grade)}20; color: ${getGradeColorPdf(kpi.grade)}; margin-top: 10px;">
              Grade ${kpi.grade} - ${getGradeText(kpi.grade)}
            </div>
          </div>
          <div class="kpi-card">
            <div class="value" style="color: #2563eb">${kpi.kpiHasilKinerja}</div>
            <div class="label">KPI Hasil Kinerja</div>
          </div>
          <div class="kpi-card">
            <div class="value" style="color: #7c3aed">${kpi.kpiEfektivitasWaktu}%</div>
            <div class="label">Tepat Waktu (informasi)</div>
          </div>
        </div>

        ${clientListHtml}

        <div class="detail-section">
          <h3>Asal angka KPI</h3>
          ${(() => {
            const b = kpiBreakdown(kpi);
            const row = (label, val, red) => `<div class="detail-row"><span class="detail-label">${label}</span><span class="detail-value" style="color: ${red && val ? '#dc2626' : '#333'}">${val}</span></div>`;
            return [
              row(`Poin dasar (${b.jobs} pekerjaan × 100)`, b.base),
              row(`Selesai lewat tenggat (${b.lateJobs} pekerjaan)`, -b.late, true),
              row('Jenis pajak dikirim terlambat', -b.task, true),
              row('Surat Teguran / SP2DK', -b.letters, true),
              row('Revisi admin', b.adjust, b.adjust < 0),
              row(`Total poin ÷ ${b.jobs} pekerjaan`, `${b.total} ÷ ${b.jobs} = ${kpi.overallKpi}`),
            ].join('');
          })()}
        </div>

        <div class="status-section ${kpi.overallKpi >= 80 ? 'status-good' : kpi.overallKpi >= 60 ? 'status-warning' : 'status-danger'}">
          <strong>Status: </strong>
          ${kpi.spLevel > 0
            ? `<span style="color: #dc2626;">Kandidat SP - KPI di bawah standar</span>`
            : kpi.overallKpi >= 80
              ? '<span style="color: #16a34a;">Performa Baik</span>'
              : kpi.overallKpi >= 60
                ? '<span style="color: #ca8a04;">Perlu Peningkatan</span>'
                : '<span style="color: #dc2626;">Perlu Perhatian Khusus</span>'
          }
        </div>

        <div class="footer">
          <p>Laporan digenerate pada: ${new Date().toLocaleDateString('id-ID', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
          })}</p>
          <p style="margin-top: 10px;">Rumus KPI: rata-rata poin semua pekerjaan selesai (100 per pekerjaan, dikurangi keterlambatan, Surat Teguran, dan SP2DK, ditambah revisi admin). Persentase tepat waktu hanya informasi.</p>
        </div>
      </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    printWindow.document.write(printContent);
    printWindow.document.close();
    printWindow.onload = () => {
      printWindow.print();
    };
  };

  // For karyawan, show only their own KPI
  const myKpi = user.role === 'karyawan' ? kpiData.find(k => k.userId === user.id) : null;

  if (loading) {
    return <div className="text-center py-8">Memuat data KPI...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">KPI Pajak</h1>
          <p className="text-gray-600 mt-1">Monitor KPI kinerja dan efektivitas tim pajak</p>
        </div>
        {['super_admin', 'owner', 'pengurus', 'sdm'].includes(user.role) && (
          <Button
            onClick={generatePdfReport}
            disabled={isGeneratingPdf || kpiData.length === 0}
            variant="outline"
          >
            <Printer className="w-4 h-4 mr-2" />
            {isGeneratingPdf ? 'Menyiapkan...' : 'Cetak Laporan PDF'}
          </Button>
        )}
      </div>

      {/* Period Selector */}
      <Card>
        <CardContent className="pt-4">
          <div className="flex flex-col md:flex-row items-center justify-center gap-4">
            {/* Quick Navigation */}
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" onClick={goToPrevMonth}>
                <ChevronLeft className="w-5 h-5" />
              </Button>
              <div className="text-xl font-semibold min-w-[200px] text-center">
                {MONTHS[selectedMonth - 1]} {selectedYear}
              </div>
              <Button variant="ghost" size="icon" onClick={goToNextMonth}>
                <ChevronRight className="w-5 h-5" />
              </Button>
            </div>

            {/* Custom Filter Dropdowns */}
            <div className="flex items-center gap-2 border-l pl-4">
              <Select value={String(selectedMonth)} onValueChange={(val) => setSelectedMonth(Number(val))}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="Pilih Bulan" />
                </SelectTrigger>
                <SelectContent>
                  {MONTHS.map((month, idx) => (
                    <SelectItem key={idx + 1} value={String(idx + 1)}>
                      {month}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={String(selectedYear)} onValueChange={(val) => setSelectedYear(Number(val))}>
                <SelectTrigger className="w-[100px]">
                  <SelectValue placeholder="Tahun" />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 2 + i).map(year => (
                    <SelectItem key={year} value={String(year)}>
                      {year}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Summary Cards for Managers */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-4">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-blue-600" />
                <div>
                  <div className="text-2xl font-bold">{teamStats.activeEmployees}</div>
                  <p className="text-sm text-gray-600">Karyawan dengan pekerjaan selesai</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-green-600" />
                <div>
                  <div className="text-2xl font-bold">{teamStats.clients}</div>
                  <p className="text-sm text-gray-600">Klien ditangani</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-orange-600" />
                <div>
                  <div className="text-2xl font-bold text-orange-600">{summary.issues?.warningLetters || 0}</div>
                  <p className="text-sm text-gray-600">Surat Teguran</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <div className="flex items-center gap-2">
                <FileWarning className="w-5 h-5 text-red-600" />
                <div>
                  <div className="text-2xl font-bold text-red-600">{summary.issues?.sp2dkNotices || 0}</div>
                  <p className="text-sm text-gray-600">SP2DK</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Karyawan Personal KPI */}
      {user.role === 'karyawan' && myKpi && (
        <div className="space-y-6">
          {/* KPI Score Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Overall KPI */}
            <Card className="md:col-span-1">
              <CardHeader>
                <CardTitle className="text-center">KPI Total</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-center">
                  <div className={`text-6xl font-bold ${getKpiColor(myKpi.overallKpi)}`}>
                    {myKpi.overallKpi}
                  </div>
                  <Badge className={`mt-3 text-lg px-4 py-1 ${getGradeColor(myKpi.grade)}`}>
                    {getGradeFullDescription(myKpi.grade)}
                  </Badge>
                  {myKpi.spLevel > 0 && (
                    <div className="mt-3">
                      <Badge className="bg-red-100 text-red-800">
                        <AlertCircle className="w-3 h-3 mr-1" />
                        {myKpi.spDescription}
                      </Badge>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Asal angka KPI — komponen poin yang sebenarnya dipakai */}
            <Card className="md:col-span-2">
              <CardHeader>
                <CardTitle>Dari mana angka ini?</CardTitle>
              </CardHeader>
              <CardContent>
                {(() => {
                  const b = kpiBreakdown(myKpi);
                  if (!b.jobs) {
                    return <p className="text-sm text-gray-600">Belum ada pekerjaan selesai di bulan ini, jadi KPI belum dihitung.</p>;
                  }
                  const rows = [
                    ['Poin dasar', `${b.jobs} pekerjaan × 100`, b.base, ''],
                    ['Selesai lewat tenggat', `${b.lateJobs} pekerjaan`, -b.late, 'text-red-600'],
                    ['Jenis pajak dikirim terlambat', '', -b.task, 'text-red-600'],
                    ['Surat Teguran / SP2DK', '', -b.letters, 'text-red-600'],
                    ['Revisi admin', '', b.adjust, b.adjust < 0 ? 'text-red-600' : 'text-green-700'],
                  ];
                  return (
                    <div className="text-sm">
                      {rows.map(([label, note, val, cls]) => (
                        <div key={label} className="flex items-baseline justify-between gap-3 border-b border-[#EFEDE7] py-2">
                          <span>{label}{note && <span className="text-gray-500"> · {note}</span>}</span>
                          <span className={`font-semibold tabular-nums ${val ? cls : 'text-gray-400'}`}>{val > 0 && label !== 'Poin dasar' ? '+' : ''}{val}</span>
                        </div>
                      ))}
                      {b.base - b.late - b.task - b.letters + b.adjust !== b.total && (
                        <p className="pt-2 text-xs text-gray-500">Selisih karena poin tiap pekerjaan dibatasi 0–100.</p>
                      )}
                      <div className="flex items-baseline justify-between gap-3 pt-3">
                        <span className="font-semibold">Total poin ÷ {b.jobs} pekerjaan</span>
                        <span className="font-semibold tabular-nums">{b.total} ÷ {b.jobs} = <span className={getKpiColor(myKpi.overallKpi)}>{myKpi.overallKpi}</span></span>
                      </div>
                      <p className="mt-3 text-gray-600">
                        Tepat waktu: {myKpi.kpiEfektivitasWaktu}% <span className="text-gray-500">(informasi, tidak memengaruhi KPI)</span>
                      </p>
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          </div>

          {/* Statistics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="pt-4">
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-blue-600" />
                  <div>
                    <div className="text-2xl font-bold">{myKpi.totalClients}</div>
                    <p className="text-sm text-gray-600">Klien Ditangani</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-green-600" />
                  <div>
                    <div className="text-2xl font-bold text-green-600">{myKpi.completedTasks}</div>
                    <p className="text-sm text-gray-600">Task Selesai</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-orange-600" />
                  <div>
                    <div className="text-2xl font-bold text-orange-600">{myKpi.warningLetterCount}</div>
                    <p className="text-sm text-gray-600">Surat Teguran</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="flex items-center gap-2">
                  <FileWarning className="w-5 h-5 text-red-600" />
                  <div>
                    <div className="text-2xl font-bold text-red-600">{myKpi.sp2dkCount}</div>
                    <p className="text-sm text-gray-600">SP2DK</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Client Performance Table */}
          {myKpi.jobdeskPoints && myKpi.jobdeskPoints.length > 0 && (() => {
            const uniqueGroups = Array.from(
              new Set(myKpi.jobdeskPoints.map(jp => jp.clientGroupName).filter(Boolean))
            ).sort();
            const filteredJobdeskPoints = clientGroupFilter === 'all'
              ? myKpi.jobdeskPoints
              : clientGroupFilter === '__none__'
                ? myKpi.jobdeskPoints.filter(jp => !jp.clientGroupName)
                : myKpi.jobdeskPoints.filter(jp => jp.clientGroupName === clientGroupFilter);

            return (
            <Card>
              <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <CardTitle className="flex items-center gap-2">
                    <Building2 className="w-5 h-5" />
                    Rincian Klien yang Ditangani
                  </CardTitle>
                  {uniqueGroups.length > 0 && (
                    <div className="flex items-center gap-2">
                      <Label className="text-sm whitespace-nowrap">Filter Group PT:</Label>
                      <Select value={clientGroupFilter} onValueChange={setClientGroupFilter}>
                        <SelectTrigger className="w-[200px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Semua Group</SelectItem>
                          {uniqueGroups.map(group => (
                            <SelectItem key={group} value={group}>{group}</SelectItem>
                          ))}
                          <SelectItem value="__none__">Tanpa Group</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>No</TableHead>
                        <TableHead>Klien</TableHead>
                        <TableHead>Group PT</TableHead>
                        <TableHead>Jobdesk</TableHead>
                        <TableHead className="text-center">Poin Dasar</TableHead>
                        <TableHead className="text-center">Keterlambatan Jobdesk</TableHead>
                        <TableHead className="text-center">Task Type Telat</TableHead>
                        <TableHead className="text-center">Surat Teguran</TableHead>
                        <TableHead className="text-center">SP2DK</TableHead>
                        <TableHead className="text-center">Revisi Poin</TableHead>
                        <TableHead className="text-center">Total Poin</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredJobdeskPoints.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={11} className="text-center text-gray-500 py-6">
                            Tidak ada data untuk filter group ini
                          </TableCell>
                        </TableRow>
                      )}
                      {filteredJobdeskPoints.map((jp, idx) => (
                        <TableRow key={jp.jobdeskId || idx} className={jp.isLate || jp.lateTaskTypeCount > 0 ? 'bg-orange-50' : ''}>
                          <TableCell>{idx + 1}</TableCell>
                          <TableCell className="font-medium">{jp.clientName || '-'}</TableCell>
                          <TableCell className="text-gray-500">{jp.clientGroupName || '-'}</TableCell>
                          <TableCell>
                            {jp.jobdeskTitle}
                            {jp.isLate && (
                              <Badge className="ml-2 bg-orange-100 text-orange-800 text-xs">Terlambat</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-center">{jp.basePoint}</TableCell>
                          <TableCell className="text-center">
                            {jp.isLate ? (
                              <span className="text-orange-600">-{jp.lateDeduction}</span>
                            ) : (
                              <span className="text-green-600">0</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center">
                            {jp.lateTaskTypeCount > 0 ? (
                              <div>
                                <span className="text-orange-600">-{jp.taskTypeDeduction}</span>
                                <div className="text-xs text-gray-500 mt-1">
                                  {(jp.lateTaskTypes || []).map(t => {
                                    const labels = { pph_21: 'PPh 21', pph_unifikasi: 'PPh Unifikasi', pph_25: 'PPh 25', ppn: 'PPN', pph_badan: 'PPh Badan', pph_05: 'PPh 0,5%', laporan_tahunan: 'Lap. Tahunan' };
                                    return labels[t] || t;
                                  }).join(', ')}
                                </div>
                              </div>
                            ) : (
                              <span className="text-gray-400">0</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center">
                            {jp.warningCount > 0 ? (
                              <span className="text-red-600">-{jp.warningDeduction} ({jp.warningCount})</span>
                            ) : (
                              <span className="text-gray-400">0</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center">
                            {jp.sp2dkCount > 0 ? (
                              <span className="text-red-600">-{jp.sp2dkDeduction} ({jp.sp2dkCount})</span>
                            ) : (
                              <span className="text-gray-400">0</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center">
                            {jp.adminAdjustment !== 0 ? (
                              <div title={jp.adminAdjustmentReason}>
                                <span className={jp.adminAdjustment > 0 ? "text-green-600 font-bold" : "text-red-600 font-bold"}>
                                  {jp.adminAdjustment > 0 ? '+' : ''}{jp.adminAdjustment}
                                </span>
                              </div>
                            ) : (
                              <span className="text-gray-400">0</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center">
                            <span className={`font-bold ${jp.finalPoint >= 90 ? 'text-green-600' : jp.finalPoint >= 60 ? 'text-blue-600' : 'text-red-600'}`}>
                              {jp.finalPoint}
                            </span>
                          </TableCell>
                        </TableRow>
                      ))}
                      {/* Total Row */}
                      <TableRow className="bg-gray-100 font-bold">
                        <TableCell colSpan={4}>Total</TableCell>
                        <TableCell className="text-center">{myKpi.jobdeskPoints.length * 100}</TableCell>
                        <TableCell className="text-center text-orange-600">
                          {myKpi.totalLateJobs > 0 ? `-${myKpi.totalLateDeduction}` : '0'}
                        </TableCell>
                        <TableCell className="text-center text-orange-600">
                          {myKpi.totalLateTaskTypes > 0 ? `-${myKpi.totalTaskTypeDeduction}` : '0'}
                        </TableCell>
                        <TableCell className="text-center text-red-600">
                          {myKpi.totalWarnings > 0 ? `-${myKpi.totalWarnings * 5}` : '0'}
                        </TableCell>
                        <TableCell className="text-center text-red-600">
                          {myKpi.totalSp2dk > 0 ? `-${myKpi.totalSp2dk * 5}` : '0'}
                        </TableCell>
                        <TableCell className="text-center font-bold">
                          {myKpi.jobdeskPoints.reduce((sum, jp) => sum + (jp.adminAdjustment || 0), 0) !== 0 ? (
                            <span className={myKpi.jobdeskPoints.reduce((sum, jp) => sum + (jp.adminAdjustment || 0), 0) > 0 ? "text-green-600" : "text-red-600"}>
                              {myKpi.jobdeskPoints.reduce((sum, jp) => sum + (jp.adminAdjustment || 0), 0) > 0 ? '+' : ''}{myKpi.jobdeskPoints.reduce((sum, jp) => sum + (jp.adminAdjustment || 0), 0)}
                            </span>
                          ) : '0'}
                        </TableCell>
                        <TableCell className="text-center">
                          <span className="text-lg font-bold">{myKpi.totalPoints}</span>
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
                <div className="mt-4 p-3 bg-blue-50 rounded-lg">
                  <p className="text-sm">
                    <strong>Rumus KPI:</strong> Setiap jobdesk selesai = 100 poin |
                    Terlambat jobdesk = -5 poin | Task type telat (PPh/PPN) = -5 poin per jenis | Surat Teguran DJP = -5 poin | SP2DK = -5 poin |
                    <strong className="ml-2">Rata-rata KPI = Total Poin / Jumlah Jobdesk = {myKpi.totalPoints} / {myKpi.totalJobdesks} = {myKpi.averageKpi}</strong>
                  </p>
                </div>
              </CardContent>
            </Card>
            );
          })()}
        </div>
      )}

      {/* Manager View - Team KPI Table */}
      {user.role !== 'karyawan' && (
        <Card>
          <CardHeader>
            <CardTitle>KPI Tim - {MONTHS[selectedMonth - 1]} {selectedYear}</CardTitle>
          </CardHeader>
          <CardContent>
            {kpiData.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                Tidak ada data KPI untuk periode ini
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Karyawan</TableHead>
                      <TableHead>Divisi</TableHead>
                      <TableHead className="text-center">Klien</TableHead>
                      <TableHead className="text-center">Hasil Kinerja</TableHead>
                      <TableHead className="text-center" title="Persentase pekerjaan selesai sebelum tenggat. Hanya informasi, tidak ikut dihitung ke KPI.">Tepat Waktu (info)</TableHead>
                      <TableHead className="text-center">KPI Total</TableHead>
                      <TableHead className="text-center">Grade</TableHead>
                      <TableHead className="text-center">Status</TableHead>
                      <TableHead className="text-center">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {kpiData.map(kpi => (
                      <TableRow key={kpi.userId}>
                        <TableCell>
                          <div>
                            <div className="font-medium">{kpi.userName}</div>
                            <div className="text-xs text-gray-500">{kpi.userEmail}</div>
                          </div>
                        </TableCell>
                        <TableCell>{kpi.divisionName || '-'}</TableCell>
                        <TableCell className="text-center">{kpi.totalClients}</TableCell>
                        {/* Tanpa pekerjaan selesai = belum ada data, bukan nilai 0 */}
                        {kpi.totalJobdesks > 0 ? (
                          <>
                            <TableCell className="text-center">
                              <span className={`font-semibold ${getKpiColor(kpi.kpiHasilKinerja)}`}>
                                {kpi.kpiHasilKinerja}
                              </span>
                            </TableCell>
                            <TableCell className="text-center">
                              <span className="font-semibold text-gray-600">{kpi.kpiEfektivitasWaktu}%</span>
                            </TableCell>
                            <TableCell className="text-center">
                              <span className={`text-lg font-bold ${getKpiColor(kpi.overallKpi)}`}>
                                {kpi.overallKpi}
                              </span>
                            </TableCell>
                          </>
                        ) : (
                          <TableCell colSpan={3} className="text-center text-sm text-gray-500">
                            Belum ada pekerjaan selesai
                          </TableCell>
                        )}
                        <TableCell className="text-center">
                          <Badge className={`${getGradeColor(kpi.grade)}`}>
                            {kpi.grade}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-center">
                          {kpi.spLevel > 0 ? (
                            <Badge className="bg-red-100 text-red-800">
                              <AlertCircle className="w-3 h-3 mr-1" />
                              Kandidat SP
                            </Badge>
                          ) : (
                            <Badge className={`${getGradeColor(kpi.grade)}`}>
                              {kpi.grade === 'A' && 'Sangat Baik'}
                              {kpi.grade === 'B' && 'Baik'}
                              {kpi.grade === 'C' && 'Cukup'}
                              {kpi.grade === 'D' && 'Kurang'}
                              {kpi.grade === 'E' && 'Sangat Kurang'}
                              {kpi.grade === '-' && '-'}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-center">
                          <div className="flex justify-center items-center space-x-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setSelectedEmployeeKpi(kpi);
                                setShowEmployeeDetail(true);
                              }}
                              title="Lihat Detail Klien"
                            >
                              <Eye className="w-4 h-4 text-blue-600" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => generateIndividualPdf(kpi)}
                              title="Download KPI PDF"
                            >
                              <Download className="w-4 h-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Cara KPI dihitung — sama persis dengan perhitungan di server */}
      <Card className="border-[#CFE7E2] bg-[#F1F8F6]">
        <CardHeader>
          <CardTitle>Cara KPI dihitung</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <p className="text-[15px] leading-relaxed">
              <b>KPI = rata-rata poin semua pekerjaan yang selesai di bulan tersebut.</b> Poin tiap pekerjaan:
            </p>
            <ul className="mt-2 space-y-1 text-sm text-[#3A3F46]">
              {POINT_RULES.map((r) => <li key={r.key}>• {r.text}</li>)}
            </ul>
            <p className="mt-3 text-sm text-[#4A4F57]">
              Kolom <b>Tepat waktu</b> (persentase pekerjaan selesai sebelum tenggat) hanya sebagai <b>informasi</b> dan
              tidak ikut dihitung ke KPI. Pekerjaan yang belum selesai belum dihitung.
            </p>
          </div>
          <div>
            <h4 className="mb-2 font-semibold">Grade</h4>
            <div className="flex flex-wrap gap-2">
              {GRADES.map((g) => (
                <Badge key={g.grade} className={getGradeColor(g.grade)}>{g.grade}: {g.range} ({g.label})</Badge>
              ))}
            </div>
            <p className="mt-2 text-sm text-[#4A4F57]">
              KPI di bawah {WATCH_THRESHOLD} perlu pembinaan; di bawah {SP_THRESHOLD} otomatis ditandai sebagai kandidat Surat Peringatan.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Employee KPI Detail Modal (For Manager/Admin) */}
      <Dialog open={showEmployeeDetail} onOpenChange={setShowEmployeeDetail}>
        <DialogContent className="max-w-[95vw] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Detail KPI: {selectedEmployeeKpi?.userName}</DialogTitle>
            <DialogDescription>
              Rincian poin dan pemotongan berdasarkan setiap jobdesk klien
            </DialogDescription>
          </DialogHeader>
          
          {(() => {
            const uniqueGroupsAdmin = Array.from(
              new Set(selectedEmployeeKpi?.jobdeskPoints?.map(jp => jp.clientGroupName).filter(Boolean) || [])
            ).sort();
            const filteredJobdeskPointsAdmin = adminClientGroupFilter === 'all'
              ? (selectedEmployeeKpi?.jobdeskPoints || [])
              : adminClientGroupFilter === '__none__'
                ? (selectedEmployeeKpi?.jobdeskPoints || []).filter(jp => !jp.clientGroupName)
                : (selectedEmployeeKpi?.jobdeskPoints || []).filter(jp => jp.clientGroupName === adminClientGroupFilter);

            return (
              <>
                {uniqueGroupsAdmin.length > 0 && (
                  <div className="flex items-center gap-2 mt-4 justify-end">
                    <Label className="text-sm whitespace-nowrap">Filter Group PT:</Label>
                    <Select value={adminClientGroupFilter} onValueChange={setAdminClientGroupFilter}>
                      <SelectTrigger className="w-[200px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Semua Group</SelectItem>
                        {uniqueGroupsAdmin.map(group => (
                          <SelectItem key={group} value={group}>{group}</SelectItem>
                        ))}
                        <SelectItem value="__none__">Tanpa Group</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
          <div className="overflow-x-auto mt-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Klien</TableHead>
                  <TableHead>Group PT</TableHead>
                  <TableHead>Jobdesk</TableHead>
                  <TableHead className="text-center">Poin Dasar</TableHead>
                  <TableHead className="text-center">Terlambat</TableHead>
                  <TableHead className="text-center">Task Telat</TableHead>
                  <TableHead className="text-center">Teguran</TableHead>
                  <TableHead className="text-center">SP2DK</TableHead>
                  <TableHead className="text-center">Revisi Poin</TableHead>
                  <TableHead className="text-center">Total Poin</TableHead>
                  {user.role !== 'karyawan' && <TableHead className="text-center">Aksi</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredJobdeskPointsAdmin.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={11} className="text-center text-gray-500 py-6">
                      Belum ada data jobdesk selesai di bulan ini
                    </TableCell>
                  </TableRow>
                )}
                {filteredJobdeskPointsAdmin.map((jp, idx) => (
                  <TableRow key={jp.jobdeskId || idx} className={jp.isLate || jp.lateTaskTypeCount > 0 ? 'bg-orange-50' : ''}>
                    <TableCell className="font-medium">{jp.clientName || '-'}</TableCell>
                    <TableCell className="text-gray-500">{jp.clientGroupName || '-'}</TableCell>
                    <TableCell>
                      {jp.jobdeskTitle}
                      {jp.isLate && <Badge className="ml-2 bg-orange-100 text-orange-800 text-xs">Terlambat</Badge>}
                    </TableCell>
                    <TableCell className="text-center">{jp.basePoint}</TableCell>
                    <TableCell className="text-center">
                      {jp.isLate ? <span className="text-orange-600">-{jp.lateDeduction}</span> : <span className="text-green-600">0</span>}
                    </TableCell>
                    <TableCell className="text-center">
                      {jp.lateTaskTypeCount > 0 ? (
                        <div>
                          <span className="text-orange-600">-{jp.taskTypeDeduction}</span>
                          <div className="text-xs text-gray-500 mt-1">{(jp.lateTaskTypes || []).map(t => {
                            const labels = { pph_21: 'PPh 21', pph_unifikasi: 'PPh Unifikasi', pph_25: 'PPh 25', ppn: 'PPN', pph_badan: 'PPh Badan', pph_05: 'PPh 0,5%', laporan_tahunan: 'Lap. Tahunan' };
                            return labels[t] || t;
                          }).join(', ')}</div>
                        </div>
                      ) : <span className="text-gray-400">0</span>}
                    </TableCell>
                    <TableCell className="text-center">
                      {jp.warningCount > 0 ? <span className="text-red-600">-{jp.warningDeduction}</span> : <span className="text-gray-400">0</span>}
                    </TableCell>
                    <TableCell className="text-center">
                      {jp.sp2dkCount > 0 ? <span className="text-red-600">-{jp.sp2dkDeduction}</span> : <span className="text-gray-400">0</span>}
                    </TableCell>
                    <TableCell className="text-center">
                      {jp.adminAdjustment !== 0 ? (
                        <div title={jp.adminAdjustmentReason}>
                          <span className={jp.adminAdjustment > 0 ? "text-green-600 font-bold" : "text-red-600 font-bold"}>
                            {jp.adminAdjustment > 0 ? '+' : ''}{jp.adminAdjustment}
                          </span>
                        </div>
                      ) : <span className="text-gray-400">0</span>}
                    </TableCell>

                    <TableCell className="text-center">
                      <span className={`font-bold ${jp.finalPoint >= 90 ? 'text-green-600' : jp.finalPoint >= 60 ? 'text-blue-600' : 'text-red-600'}`}>
                        {jp.finalPoint}
                      </span>
                    </TableCell>
                    {user.role !== 'karyawan' && (
                      <TableCell className="text-center">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setAdjustmentForm({
                              jobdeskId: jp.jobdeskId,
                              jobdeskTitle: jp.jobdeskTitle,
                              clientName: jp.clientName,
                              adminPointAdjustment: jp.adminAdjustment || 0,
                              adminAdjustmentReason: jp.adminAdjustmentReason || ''
                            });
                            setShowAdjustmentModal(true);
                          }}
                        >
                          <Edit className="w-4 h-4 mr-1" />
                          Revisi
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex justify-end mt-4">
            <Button onClick={() => setShowEmployeeDetail(false)}>Tutup</Button>
          </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Point Adjustment Modal */}
      <Dialog open={showAdjustmentModal} onOpenChange={setShowAdjustmentModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revisi Poin Jobdesk</DialogTitle>
            <DialogDescription>
              Penyesuaian manual poin untuk klien {adjustmentForm.clientName}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label>Jobdesk</Label>
              <Input value={adjustmentForm.jobdeskTitle} disabled />
            </div>
            <div>
              <Label>Penyesuaian Poin (Contoh: 5 atau -5)</Label>
              <Input 
                type="number" 
                value={adjustmentForm.adminPointAdjustment}
                onChange={e => setAdjustmentForm({...adjustmentForm, adminPointAdjustment: e.target.value})}
              />
              <p className="text-xs text-gray-500 mt-1">Gunakan angka positif (misal: 5) untuk kompensasi sakit/cuti. Gunakan angka negatif untuk penalti tambahan.</p>
            </div>
            <div>
              <Label>Alasan Penyesuaian</Label>
              <Textarea 
                value={adjustmentForm.adminAdjustmentReason}
                onChange={e => setAdjustmentForm({...adjustmentForm, adminAdjustmentReason: e.target.value})}
                placeholder="Contoh: Karyawan sakit 3 hari dengan surat dokter"
              />
            </div>
          </div>
          <div className="flex justify-end space-x-2">
            <Button variant="outline" onClick={() => setShowAdjustmentModal(false)}>Batal</Button>
            <Button onClick={handleSaveAdjustment}>Simpan Revisi</Button>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}
