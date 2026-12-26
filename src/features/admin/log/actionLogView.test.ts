import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatMxn } from '@/data/admin/courses/money';
import type { ActionLogEntry } from '@/data/admin/log/types';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { showDate } from '../courseAdminDates';
import {
  actionLabel,
  actionSummary,
  actorName,
  actorRole,
  priceProductOf,
  targetLabel,
} from './actionLogView';

const copy = adminSettingsText.log;
const PRODUCT = '11111111-1111-4111-8111-111111111111';
const AT = '2027-03-01T10:00:00+00:00';

const entry = (patch: Partial<ActionLogEntry> = {}): ActionLogEntry => ({
  at: AT,
  source: 'panel',
  action: 'coupon_created',
  group: 'coupons',
  actorAlias: 'Admin de prueba',
  actorRole: 'admin',
  targetAlias: null,
  targetLabel: null,
  targetId: null,
  detail: {},
  ...patch,
});

describe('actionLabel', () => {
  it('dice cada acción conocida en palabras', () => {
    expect(actionLabel(entry())).toBe(copy.actions.coupon_created);
    expect(actionLabel(entry({ action: 'role_changed' }))).toBe(copy.actions.role_changed);
  });

  it('las acciones que suma la migración de cobros por atender tienen su texto', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20270122000002_admin_money_attention.sql'),
      'utf8',
    );
    const start = sql.indexOf('v_current || array[');
    const added = [...sql.slice(start, sql.indexOf(']', start)).matchAll(/'([a-z_]+)'/g)].map(
      (match) => match[1] ?? '',
    );
    expect(added).toHaveLength(6);
    const labels: Record<string, string> = copy.actions;
    for (const action of added) {
      expect(labels[action], action).toBeTruthy();
      expect(actionLabel(entry({ action }))).toBe(labels[action]);
    }
  });

  it('las acciones que suma la migración de los correos al alumno tienen su texto', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20270122000004_student_emails.sql'),
      'utf8',
    );
    const start = sql.indexOf('v_current || array[');
    const added = [...sql.slice(start, sql.indexOf(']', start)).matchAll(/'([a-z_]+)'/g)].map(
      (match) => match[1] ?? '',
    );
    expect(added).toEqual(['upcoming_open_notified', 'access_email_sent']);
    const labels: Record<string, string> = copy.actions;
    for (const action of added) {
      expect(labels[action], action).toBeTruthy();
      expect(actionLabel(entry({ action }))).toBe(labels[action]);
    }
  });

  it('la acción que suma la migración de las herramientas de la apertura tiene su texto', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20270122000005_opening_tools.sql'),
      'utf8',
    );
    const start = sql.indexOf('v_current || array[');
    const added = [...sql.slice(start, sql.indexOf(']', start)).matchAll(/'([a-z_]+)'/g)].map(
      (match) => match[1] ?? '',
    );
    expect(added).toEqual(['access_batch_given']);
    const labels: Record<string, string> = copy.actions;
    for (const action of added) expect(labels[action], action).toBeTruthy();
  });

  it('las acciones que suma el libro de pagos a instructores tienen su texto', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20270210000001_instructor_payouts.sql'),
      'utf8',
    );
    const start = sql.indexOf('v_current || array[');
    const added = [...sql.slice(start, sql.indexOf(']', start)).matchAll(/'([a-z_]+)'/g)].map(
      (match) => match[1] ?? '',
    );
    expect(added).toEqual([
      'royalty_month_closed',
      'royalty_payout_recorded',
      'royalty_payout_voided',
    ]);
    const labels: Record<string, string> = copy.actions;
    for (const action of added) {
      expect(labels[action], action).toBeTruthy();
      expect(actionLabel(entry({ action }))).toBe(labels[action]);
    }
  });

  it('una bandera dice si se prendió o se apagó', () => {
    const flag = (enabled: boolean) =>
      entry({ action: 'feature_flag_set', detail: { enabled, before: !enabled } });
    expect(actionLabel(flag(true))).toBe(copy.flagOn);
    expect(actionLabel(flag(false))).toBe(copy.flagOff);
  });

  it('una acción que esta versión no conoce sale con su nombre, no se esconde', () => {
    expect(actionLabel(entry({ action: 'algo_nuevo' }))).toBe(copy.unknownAction('algo_nuevo'));
  });
});

describe('targetLabel', () => {
  it('de una bandera pone el nombre que ve el admin en Funciones', () => {
    const row = entry({ action: 'feature_flag_set', targetLabel: 'blog', targetId: 'blog' });
    expect(targetLabel(row)).toBe(adminSettingsText.flags.items.blog.name);
  });

  it('de una regla pone su título, y de una clave que no es del panel su nombre', () => {
    const rule = (key: string) => entry({ action: 'setting_updated', targetLabel: key });
    expect(targetLabel(rule('device_policy'))).toBe(
      adminSettingsText.rules.items.device_policy.title,
    );
    expect(targetLabel(rule('registration_open'))).toBe(copy.settings.registration_open);
    expect(targetLabel(rule('otra_clave'))).toBe('otra_clave');
  });

  it('de lo demás, lo que mandó la base', () => {
    expect(targetLabel(entry({ targetLabel: 'CUPON' }))).toBe('CUPON');
    expect(targetLabel(entry())).toBeNull();
  });
});

describe('actionSummary', () => {
  it('de un precio dice de cuánto a cuánto, con lo que guardó la bitácora', () => {
    const row = entry({
      action: 'price_added',
      detail: { product: PRODUCT, amount_mxn: 12, before_amount_mxn: '10.00' },
    });
    expect(actionSummary(row)).toBe(copy.priceChange(formatMxn(10), formatMxn(12)));
    const first = entry({
      action: 'price_added',
      detail: { product: PRODUCT, amount_mxn: 12, before_amount_mxn: null },
    });
    expect(actionSummary(first)).toBe(copy.priceFirst(formatMxn(12)));
  });

  it('de una regla dice cada campo, de qué valor a cuál', () => {
    const row = entry({
      action: 'setting_updated',
      targetLabel: 'device_policy',
      detail: {
        changes: { windowHours: { from: 24, to: 48 }, blockSwitching: { from: false, to: true } },
        fields: [],
        changed: 2,
      },
    });
    const fields = adminSettingsText.rules.items.device_policy.fields;
    expect(actionSummary(row)).toBe(
      [
        copy.settingChange(fields.windowHours.label, '24', '48'),
        copy.settingChange(fields.blockSwitching.label, 'No', 'Sí'),
      ].join('. '),
    );
  });

  it('del aviso para todos dice que cambió, sin repetir lo que dice el aviso', () => {
    const row = entry({
      action: 'setting_updated',
      targetLabel: 'site_notice',
      detail: {
        changes: { enabled: { from: false, to: true } },
        fields: ['text', 'tone'],
        changed: 3,
      },
    });
    expect(targetLabel(row)).toBe(copy.settings.site_notice);
    expect(actionSummary(row)).toBe(
      [
        copy.settingChange(copy.settingFields.enabled, 'No', 'Sí'),
        copy.settingField(copy.settingFields.text),
        copy.settingField(copy.settingFields.tone),
      ].join('. '),
    );
  });

  it('de las tasas del reporte de regalías dice cuál cambió, de cuánto a cuánto y desde cuándo', () => {
    const row = entry({
      action: 'setting_updated',
      targetLabel: 'royalty_taxes',
      detail: {
        changes: { ivaPct: { from: 16, to: 0 } },
        fields: [],
        changed: 1,
        effective_from: '2027-03-01',
      },
    });
    expect(targetLabel(row)).toBe(copy.settings.royalty_taxes);
    expect(actionSummary(row)).toBe(
      [
        copy.settingChange(copy.settingFields.ivaPct, '16', '0'),
        copy.settingFrom('marzo de 2027'),
      ].join('. '),
    );
  });

  it('de un lote de accesos dice cuántas cuentas, sin correos', () => {
    const row = entry({
      action: 'access_batch_given',
      detail: { scope: 'subject', ends_at: AT, requested: 5, given: 3, already: 1, missing: 1 },
    });
    expect(actionLabel(row)).toBe(copy.actions.access_batch_given);
    expect(actionSummary(row)).toBe(copy.batchGiven(3, 1, 1, showDate(AT)));
    expect(actionSummary(row)).not.toContain('@');
    expect(actionSummary(entry({ action: 'access_batch_given', detail: {} }))).toBeNull();
  });

  it('de un campo de texto solo dice que cambió', () => {
    const row = entry({
      action: 'setting_updated',
      targetLabel: 'email_delivery',
      detail: { changes: { enabled: { from: false, to: true } }, fields: ['paused'], changed: 2 },
    });
    expect(actionSummary(row)).toBe(
      [
        copy.settingChange(copy.settingFields.enabled, 'No', 'Sí'),
        copy.settingField(copy.settingFields.paused),
      ].join('. '),
    );
  });

  it('de una regla con demasiados campos dice cuántos', () => {
    const row = entry({ action: 'setting_updated', targetLabel: 'x', detail: { changed: 31 } });
    expect(actionSummary(row)).toBe(copy.settingMany(31));
  });

  it('de un rol dice de cuál a cuál', () => {
    const row = entry({
      action: 'role_changed',
      source: 'role',
      detail: { old_role: 'student', new_role: 'instructor' },
    });
    expect(actionSummary(row)).toBe(copy.roleChange(copy.roles.student, copy.roles.instructor));
  });

  it('de un promotor dice sus dos comisiones', () => {
    const row = entry({
      action: 'promoter_update',
      source: 'promoter',
      detail: { direct_pct: 10, second_pct: 5 },
    });
    expect(actionSummary(row)).toBe(copy.promoterRates('10', '5'));
    expect(actionSummary(entry({ action: 'promoter_revoke', detail: {} }))).toBeNull();
  });

  it('de un acceso dice hasta cuándo y de la regalía en cuántas partes quedó', () => {
    const access = entry({ action: 'access_granted', detail: { ends_at: AT } });
    expect(actionSummary(access)).toBe(copy.accessUntil(showDate(AT)));
    const royalty = entry({ action: 'royalty_updated', detail: { parts: 2, total_pct: 30 } });
    expect(actionSummary(royalty)).toBe(copy.royaltyParts(2, '30'));
  });

  it('de un cierre dice el mes, y de un pago o su anulación el monto y el mes que paga', () => {
    const closed = entry({ action: 'royalty_month_closed', detail: { month: '2027-02-01' } });
    expect(actionSummary(closed)).toBe(copy.monthClosed('febrero de 2027'));
    const paid = entry({
      action: 'royalty_payout_recorded',
      detail: { month: '2027-02-01', amount_mxn: '300.00', receipt: false },
    });
    expect(actionSummary(paid)).toBe(copy.payoutOf(formatMxn(300), 'febrero de 2027'));
    const voided = entry({
      action: 'royalty_payout_voided',
      detail: { month: '2027-02-01', amount_mxn: -300 },
    });
    expect(actionSummary(voided)).toBe(copy.payoutOf(formatMxn(-300), 'febrero de 2027'));
    expect(
      actionSummary(entry({ action: 'royalty_month_closed', detail: { month: 'febrero' } })),
    ).toBeNull();
  });

  it('sin datos que leer no inventa nada', () => {
    expect(actionSummary(entry())).toBeNull();
    expect(actionSummary(entry({ action: 'price_added', detail: {} }))).toBeNull();
    expect(actionSummary(entry({ action: 'access_granted', detail: { ends_at: 'x' } }))).toBeNull();
  });
});

describe('quién lo hizo', () => {
  it('pone el alias y el rol', () => {
    expect(actorName(entry())).toBe('Admin de prueba');
    expect(actorRole(entry())).toBe(copy.roles.admin);
  });

  it('sin autor fue el sistema, y con autor sin alias la cuenta ya no existe', () => {
    expect(actorName(entry({ actorAlias: null, actorRole: null }))).toBe(copy.system);
    const gone = entry({ actorAlias: null, actorRole: 'student' });
    expect(actorName(gone)).toBe(copy.noActor);
    expect(actorRole(gone)).toBeNull();
  });
});

describe('priceProductOf', () => {
  it('de un precio saca su producto, y de un producto su propio id', () => {
    expect(priceProductOf(entry({ action: 'price_added', detail: { product: PRODUCT } }))).toBe(
      PRODUCT,
    );
    expect(priceProductOf(entry({ action: 'product_updated', targetId: PRODUCT }))).toBe(PRODUCT);
  });

  it('de lo demás, o de un id que no lo es, nada', () => {
    expect(priceProductOf(entry({ targetId: PRODUCT }))).toBeNull();
    expect(priceProductOf(entry({ action: 'price_added', detail: { product: 'x' } }))).toBeNull();
    expect(priceProductOf(entry({ action: 'price_added', detail: {} }))).toBeNull();
  });
});
