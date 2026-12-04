import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router';
import { clientsApi, ebmApi } from '@/lib/api';
import { customerTinVerificationMessage } from '@/lib/ebmDisplayUtils';
import { Layout } from '../../layout/Layout';
import {
  ArrowLeft,
  Save,
  Loader2,
  Users,
  User,
  MapPin,
  CreditCard,
  ToggleLeft,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/app/components/ui/button';
import { Input } from '@/app/components/ui/input';
import { Textarea } from '@/app/components/ui/textarea';
import { Skeleton } from '@/app/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/app/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/app/components/ui/card';
import { Label } from '@/app/components/ui/label';
import { Switch } from '@/app/components/ui/switch';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { isModuleEnabled, useEffectiveCapabilities } from '@/contexts/CapabilityContext';
import { getRraBranchCustomerValidationError } from './clientFormValidation';

interface ClientFormData {
  name: string;
  code?: string;
  type: 'individual' | 'company';
  taxId?: string;
  contact: {
    email?: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    country?: string;
    contactPerson?: string;
  };
  paymentTerms: string;
  creditLimit: number;
  creditAccountStatus: 'ACTIVE' | 'ON_HOLD' | 'CLOSED';
  creditTermsDays: number;
  marketingConsent: boolean;
  digitalReceiptConsent: boolean;
  notes?: string;
  isActive: boolean;
}

interface ClientSaveResponse {
  success: boolean;
  ebmBranchCustomer?: {
    success: boolean;
    message?: string;
    vsdc?: { mode?: string };
  };
}

const initialFormData: ClientFormData = {
  name: '',
  type: 'individual',
  taxId: '',
  contact: {},
  paymentTerms: 'cash',
  creditLimit: 0,
  creditAccountStatus: 'ACTIVE',
  creditTermsDays: 30,
  marketingConsent: false,
  digitalReceiptConsent: false,
  isActive: true
};

export default function ClientFormPage() {
  const { t } = useTranslation();
  const { user, hasPermission } = useAuth();
  const { data: capabilities } = useEffectiveCapabilities();
  const ebmEnabled = isModuleEnabled(capabilities, 'fiscal.ebm');
  const canSubmitEbm = ebmEnabled && (hasPermission('ebm:update')
    || ['admin', 'stock_manager'].includes(user?.role || ''));
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEditMode = Boolean(id);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [verifyingTin, setVerifyingTin] = useState(false);
  const [registerWithEbmBranch, setRegisterWithEbmBranch] = useState(false);
  const [formData, setFormData] = useState<ClientFormData>(initialFormData);

  useEffect(() => {
    if (isEditMode && id) {
      fetchClient(id);
    }
  }, [id, isEditMode]);

  const fetchClient = async (clientId: string) => {
    setLoading(true);
    try {
      console.log('[ClientFormPage] Fetching client:', clientId);
      const response = await clientsApi.getById(clientId);
      
      if (response.success && response.data) {
        const client = response.data as ClientFormData & { _id: string };
        setFormData({
          name: client.name || '',
          code: client.code,
          type: client.type || 'individual',
          taxId: client.taxId || '',
          contact: client.contact || {},
          paymentTerms: (client as any).paymentTerms || 'cash',
          creditLimit: client.creditLimit || 0,
          creditAccountStatus: (client as any).creditAccountStatus || 'ACTIVE',
          creditTermsDays: Number((client as any).creditTermsDays ?? 30),
          marketingConsent: Boolean((client as any).marketingConsent),
          digitalReceiptConsent: Boolean((client as any).digitalReceiptConsent),
          notes: (client as any).notes,
          isActive: client.isActive !== false
        });
      }
    } catch (error) {
      console.error('[ClientFormPage] Failed to fetch client:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (field: string, value: any) => {
    if (field.startsWith('contact.')) {
      const contactField = field.replace('contact.', '');
      setFormData(prev => ({
        ...prev,
        contact: {
          ...prev.contact,
          [contactField]: value
        }
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        [field]: value
      }));
    }
  };

  const handleVerifyTin = async () => {
    const tin = (formData.taxId || '').replace(/\D/g, '').slice(0, 9);
    if (!/^\d{9}$/.test(tin)) {
      alert(t('clients.tinRequired'));
      return;
    }
    setVerifyingTin(true);
    try {
      const response = isEditMode && id
        ? await clientsApi.verifyEbmTin(id, { branchId: '00' })
        : await ebmApi.verifyCustomerTin({ tin, branchId: '00' });
      const verification = (response.verification || response.data) as any;
      alert(customerTinVerificationMessage(verification));
    } catch (error: any) {
      alert(error?.message || t('clients.tinVerificationFailed'));
    } finally {
      setVerifyingTin(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.name.trim()) {
      return;
    }

    if (ebmEnabled && registerWithEbmBranch) {
      const address = formData.contact.address
        || [formData.contact.city, formData.contact.state, formData.contact.country].filter(Boolean).join(', ');
      const validationError = getRraBranchCustomerValidationError({
        code: formData.code,
        allowServerGeneratedCode: !isEditMode && !formData.code?.trim(),
        taxId: formData.taxId,
        name: formData.name,
        address,
        phone: formData.contact.phone,
        email: formData.contact.email,
      });
      if (validationError) {
        toast.error(t(`clients.${validationError}`));
        return;
      }
    }

    setSaving(true);
    try {
      console.log('[ClientFormPage] Saving client:', formData);
      
      const clientData = {
        name: formData.name,
        code: formData.code?.trim() || undefined,
        type: formData.type,
        taxId: formData.taxId?.trim(),
        contact: formData.contact,
        paymentTerms: formData.paymentTerms,
        creditLimit: formData.creditLimit,
        creditAccountStatus: formData.creditAccountStatus,
        creditTermsDays: formData.creditTermsDays,
        marketingConsent: formData.marketingConsent,
        digitalReceiptConsent: formData.digitalReceiptConsent,
        notes: formData.notes,
        isActive: formData.isActive,
        ...(ebmEnabled ? { registerWithEbmBranch, ebmBranchId: '00' } : {}),
      };

      let response;
      if (isEditMode && id) {
        response = await clientsApi.update(id, clientData);
      } else {
        response = await clientsApi.create(clientData);
      }

      console.log('[ClientFormPage] Save response:', response);
      
      if (response.success) {
        const branchCustomer = (response as ClientSaveResponse).ebmBranchCustomer;
        if (branchCustomer?.success === false) {
          toast.error(branchCustomer.message || t('clients.branchSubmitFailed'));
        } else if (branchCustomer?.success === true) {
          const mode = branchCustomer.vsdc?.mode;
          toast.success(mode === 'production'
            ? t('clients.branchAccepted')
            : mode === 'mock'
              ? t('clients.branchMockSuccess')
              : t('clients.branchSandboxSuccess'));
        }
        navigate('/clients');
      }
    } catch (error) {
      console.error('[ClientFormPage] Failed to save client:', error);
      toast.error(t('clients.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="min-h-screen bg-slate-50 px-4 py-5 dark:bg-slate-950 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1400px] 2xl:max-w-[2200px] space-y-6">
            <Skeleton className="h-28 w-full rounded-xl" />
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
              <div className="space-y-6 xl:col-span-2">
                <Skeleton className="h-64 w-full rounded-xl" />
                <Skeleton className="h-80 w-full rounded-xl" />
              </div>
              <Skeleton className="h-96 w-full rounded-xl" />
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="min-h-screen bg-slate-50 px-4 py-5 dark:bg-slate-950 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1400px] 2xl:max-w-[2200px] space-y-6">
          {/* Hero Header */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
            <div className="p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <Button variant="ghost" size="sm" onClick={() => navigate('/clients')} className="h-8 w-8 p-0 dark:text-slate-300">
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                  <div className="rounded-lg bg-blue-50 p-2.5 text-blue-700 ring-1 ring-blue-100 dark:bg-blue-950/40 dark:text-blue-300 dark:ring-blue-900/60">
                    <Users className="h-5 w-5" />
                  </div>
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
                      {isEditMode ? t('clients.editClient', 'Edit Client') : t('clients.addClient', 'Add Client')}
                    </h1>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {isEditMode ? t('clients.updateSubtitle') : t('clients.createSubtitle')}
                    </p>
                  </div>
                </div>
                {isEditMode && (
                  <Button
                    permission="clients:update"
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleChange('isActive', !formData.isActive)}
                    className={`gap-1.5 dark:border-slate-700 ${formData.isActive ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300' : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'}`}
                  >
                    <ToggleLeft className="h-4 w-4" />
                    {formData.isActive ? t('common.active') : t('common.inactive')}
                  </Button>
                )}
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
              {/* Main */}
              <div className="space-y-6 xl:col-span-2">
                {/* Basic Info */}
                <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                  <CardHeader className="pb-3">
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg bg-blue-50 p-1.5 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">
                        <User className="h-4 w-4" />
                      </div>
                      <CardTitle className="text-base text-slate-900 dark:text-white">{t('clients.basicInformation')}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="name" className="text-sm text-slate-700 dark:text-slate-300">{t('clients.name')} *</Label>
                        <Input
                          id="name"
                          value={formData.name}
                          onChange={(e) => handleChange('name', e.target.value)}
                          required
                          className="h-10 bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                          placeholder={t('clients.namePlaceholder')}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="code" className="text-sm text-slate-700 dark:text-slate-300">
                          {t(registerWithEbmBranch ? 'clients.rraCustomerCodeLabel' : 'clients.code')}
                        </Label>
                        <Input
                          id="code"
                          value={formData.code || ''}
                          onChange={(e) => handleChange('code', e.target.value)}
                          maxLength={registerWithEbmBranch ? 9 : undefined}
                          placeholder={t('clients.codeAutoGenerate')}
                          className="h-10 bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                        />
                        {registerWithEbmBranch && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">{t('clients.rraCustomerCodeHint')}</p>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="type" className="text-sm text-slate-700 dark:text-slate-300">{t('clients.type')}</Label>
                        <Select value={formData.type} onValueChange={(value: 'individual' | 'company') => handleChange('type', value)}>
                          <SelectTrigger className="h-10 bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="dark:border-slate-800 dark:bg-slate-950">
                            <SelectItem value="individual" className="dark:text-slate-200">{t('clients.individual')}</SelectItem>
                            <SelectItem value="company" className="dark:text-slate-200">{t('clients.company')}</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="taxId" className="text-sm text-slate-700 dark:text-slate-300">{t('clients.taxId')}</Label>
                        <div className="flex gap-2">
                          <Input
                            id="taxId"
                            value={formData.taxId || ''}
                            onChange={(e) => handleChange('taxId', ebmEnabled
                              ? e.target.value.replace(/\D/g, '').slice(0, 9)
                              : e.target.value.slice(0, 64))}
                            inputMode={ebmEnabled ? 'numeric' : undefined}
                            maxLength={ebmEnabled ? 9 : 64}
                            className="h-10 bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                            placeholder={ebmEnabled ? t('clients.taxIdPlaceholder') : t('clients.optionalTaxIdPlaceholder')}
                          />
                          {canSubmitEbm && <Button permission="ebm:update" type="button" variant="outline" onClick={handleVerifyTin} disabled={verifyingTin || (formData.taxId || '').length !== 9} className="h-10 shrink-0 gap-1.5 dark:border-slate-700 dark:text-slate-200">
                            <ShieldCheck className="h-4 w-4" />
                            {verifyingTin ? t('clients.verifying') : t('clients.verify')}
                          </Button>}
                        </div>
                        {ebmEnabled && formData.taxId && formData.taxId.length !== 9 && (
                          <p className="text-xs text-amber-600 dark:text-amber-300">{t('clients.tinB2bHint')}</p>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="paymentTerms" className="text-sm text-slate-700 dark:text-slate-300">{t('clients.paymentTerms')}</Label>
                        <Select value={formData.paymentTerms} onValueChange={(value) => handleChange('paymentTerms', value)}>
                          <SelectTrigger className="h-10 bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="dark:border-slate-800 dark:bg-slate-950">
                            <SelectItem value="cash" className="dark:text-slate-200">{t('clients.cash')}</SelectItem>
                            {[7, 15, 30, 45, 60].map((days) => <SelectItem key={days} value={`credit_${days}`} className="dark:text-slate-200">{t('clients.creditDays', { days })}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Contact Info */}
                <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                  <CardHeader className="pb-3">
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg bg-violet-50 p-1.5 text-violet-600 dark:bg-violet-950/40 dark:text-violet-300">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <CardTitle className="text-base text-slate-900 dark:text-white">{t('clients.contactInformation')}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="email" className="text-sm text-slate-700 dark:text-slate-300">{t('clients.email')}</Label>
                        <Input
                          id="email"
                          type="email"
                          value={formData.contact.email || ''}
                          onChange={(e) => handleChange('contact.email', e.target.value)}
                          className="h-10 bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                          placeholder="email@example.com"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="phone" className="text-sm text-slate-700 dark:text-slate-300">{t('clients.phone')}</Label>
                        <Input
                          id="phone"
                          value={formData.contact.phone || ''}
                          onChange={(e) => handleChange('contact.phone', e.target.value)}
                          className="h-10 bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                          placeholder="+250 788 123 456"
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="address" className="text-sm text-slate-700 dark:text-slate-300">{t('clients.address')}</Label>
                      <Textarea
                        id="address"
                        value={formData.contact.address || ''}
                        onChange={(e) => handleChange('contact.address', e.target.value)}
                        rows={2}
                        className="bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                        placeholder={t('clients.address')}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="city" className="text-sm text-slate-700 dark:text-slate-300">{t('clients.city')}</Label>
                        <Input
                          id="city"
                          value={formData.contact.city || ''}
                          onChange={(e) => handleChange('contact.city', e.target.value)}
                          className="h-10 bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="state" className="text-sm text-slate-700 dark:text-slate-300">{t('clients.state')}</Label>
                        <Input
                          id="state"
                          value={formData.contact.state || ''}
                          onChange={(e) => handleChange('contact.state', e.target.value)}
                          className="h-10 bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="country" className="text-sm text-slate-700 dark:text-slate-300">{t('clients.country')}</Label>
                        <Input
                          id="country"
                          value={formData.contact.country || ''}
                          onChange={(e) => handleChange('contact.country', e.target.value)}
                          className="h-10 bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Sidebar */}
              <div className="space-y-6">
                {/* Actions */}
                <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                  <CardContent className="space-y-3 p-4">
                    <Button permission={isEditMode ? "clients:update" : "clients:create"} type="submit" disabled={saving || !formData.name.trim()} className="w-full gap-1.5 bg-blue-600 hover:bg-blue-700">
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                      {isEditMode ? t('clients.updateClient') : t('clients.createClient')}
                    </Button>
                    {canSubmitEbm && <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-slate-900 dark:text-white">{t('clients.registerRraCustomer')}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{t('clients.branch00')}</p>
                        </div>
                        <Switch checked={registerWithEbmBranch} onCheckedChange={setRegisterWithEbmBranch} />
                      </div>
                    </div>}
                    <Button type="button" variant="outline" onClick={() => navigate('/clients')} className="w-full dark:border-slate-700 dark:text-slate-200">
                      {t('common.cancel')}
                    </Button>
                  </CardContent>
                </Card>

                {/* Financial Settings */}
                <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                  <CardHeader className="pb-3">
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300">
                        <CreditCard className="h-4 w-4" />
                      </div>
                      <CardTitle className="text-base text-slate-900 dark:text-white">{t('clients.financialSettings')}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="creditAccountStatus" className="text-sm text-slate-700 dark:text-slate-300">{t('clients.creditAccountStatus')}</Label>
                      <Select value={formData.creditAccountStatus} onValueChange={(value: 'ACTIVE' | 'ON_HOLD' | 'CLOSED') => handleChange('creditAccountStatus', value)}>
                        <SelectTrigger id="creditAccountStatus" className="h-10 bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ACTIVE">{t('clients.creditStatusActive')}</SelectItem>
                          <SelectItem value="ON_HOLD">{t('clients.creditStatusOnHold')}</SelectItem>
                          <SelectItem value="CLOSED">{t('clients.creditStatusClosed')}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="creditLimit" className="text-sm text-slate-700 dark:text-slate-300">{t('clients.creditLimit')}</Label>
                      <Input
                        id="creditLimit"
                        type="number"
                        min="0"
                        step="0.01"
                        value={formData.creditLimit}
                        onChange={(e) => handleChange('creditLimit', parseFloat(e.target.value) || 0)}
                        className="h-10 bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="creditTermsDays" className="text-sm text-slate-700 dark:text-slate-300">{t('clients.creditTermsDays')}</Label>
                      <Input
                        id="creditTermsDays"
                        type="number"
                        min="0"
                        max="3650"
                        step="1"
                        value={formData.creditTermsDays}
                        onChange={(e) => handleChange('creditTermsDays', Math.max(0, Math.min(3650, parseInt(e.target.value, 10) || 0)))}
                        className="h-10 bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                  <CardHeader className="pb-3">
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg bg-blue-50 p-1.5 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">
                        <ShieldCheck className="h-4 w-4" />
                      </div>
                      <CardTitle className="text-base text-slate-900 dark:text-white">{t('customerAccount.consents', 'Customer preferences')}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <label className="flex items-center justify-between gap-4 rounded-lg border p-3 dark:border-slate-800">
                      <span className="text-sm font-medium text-slate-800 dark:text-slate-200">{t('customerAccount.marketingConsent', 'Marketing messages')}</span>
                      <Switch checked={formData.marketingConsent} onCheckedChange={(checked) => handleChange('marketingConsent', checked)} aria-label={t('customerAccount.marketingConsent', 'Marketing messages')} />
                    </label>
                    <label className="flex items-center justify-between gap-4 rounded-lg border p-3 dark:border-slate-800">
                      <span className="text-sm font-medium text-slate-800 dark:text-slate-200">{t('customerAccount.receiptConsent', 'Digital receipts')}</span>
                      <Switch checked={formData.digitalReceiptConsent} onCheckedChange={(checked) => handleChange('digitalReceiptConsent', checked)} aria-label={t('customerAccount.receiptConsent', 'Digital receipts')} />
                    </label>
                  </CardContent>
                </Card>

                {/* Notes */}
                <Card className="border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                  <CardHeader className="pb-3">
                    <div className="flex items-center gap-2">
                      <div className="rounded-lg bg-amber-50 p-1.5 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300">
                        <FileText className="h-4 w-4" />
                      </div>
                      <CardTitle className="text-base text-slate-900 dark:text-white">{t('clients.notes')}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <Textarea
                      id="notes"
                      value={formData.notes || ''}
                      onChange={(e) => handleChange('notes', e.target.value)}
                      rows={4}
                      className="bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      placeholder={t('clients.notesPlaceholder')}
                    />
                  </CardContent>
                </Card>
              </div>
            </div>
          </form>
        </div>
      </div>
    </Layout>
  );
}
