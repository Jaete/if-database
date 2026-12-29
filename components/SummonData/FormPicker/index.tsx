'use client';

import { useState } from 'react';
import type { ISummonForm, ISummonView, TUse } from '@/db/summons/summon';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { kindOf } from '@/lib/summon/labels';
import { effectiveForm } from '@/lib/summon/resolve';
import { hiddenFormIds, lineageOf } from '@/lib/summon/tree';
import BeastPortraitIcon from '../../Icons/BeastPortraitIcon';
import { EyeOffIcon } from '../../Icons';
import FormPickerHandles from './handles';

interface IProps {
  summon: ISummonView;
  use: TUse;
  formId: string;
  onChange: (formId: string) => void;
  /** Marks which forms only the staff sees. */
  staff: boolean;
}

const LIMIT = 6;

/** The main line on top, the branches below. */
const FormPicker = ({ summon, use, formId, onChange, staff }: IProps) => {
  const handles = useCssHandles(FormPickerHandles);
  const [all, setAll] = useState(false);
  const { forms } = summon;
  const main = forms.filter((f) => !f.parentId);
  const branches = forms.filter((f) => f.parentId);
  const hidden = hiddenFormIds(forms);
  const index = forms.findIndex((f) => f.id === formId);
  const current = forms[index];
  // The stage of the main line a branch comes out of.
  const root = lineageOf(forms, index)
    .filter((f) => !f.parentId)
    .pop();
  const nameOf = (id?: string) => forms.find((f) => f.id === id)?.name;
  const shown =
    all || branches.length <= LIMIT + 1
      ? branches
      : branches.filter((f, i) => i < LIMIT || f.id === formId);
  const roots = [...new Set(shown.map((f) => f.parentId!))];

  const pick = (form: ISummonForm) => {
    const image = effectiveForm(summon, form.id, use)?.image;
    const concealed = hidden.has(form.id);
    return (
      <button
        key={form.id}
        type="button"
        className={`${handles.summonPick}${form.id === formId ? ` ${applyModifiers(handles.summonPick, 'on')}` : ''}${staff && concealed ? ` ${applyModifiers(handles.summonPick, 'hidden')}` : ''}`}
        aria-pressed={form.id === formId}
        onClick={() => onChange(form.id)}
      >
        <span
          className={handles.summonPickThumb}
          style={
            image
              ? { backgroundImage: `url(${JSON.stringify(image)})` }
              : undefined
          }
          aria-hidden="true"
        >
          {!image && <BeastPortraitIcon className={handles.summonPickArt} />}
        </span>
        <span className={handles.summonPickText}>
          <b>{form.name}</b>
          <small>{kindOf(form)}</small>
          {staff && concealed && (
            <span className={handles.summonHidden}>
              <EyeOffIcon />
              {form.hidden ? 'Oculta' : 'Oculta pela origem'}
            </span>
          )}
        </span>
      </button>
    );
  };

  return (
    <>
      <div className={handles.summonLine}>
        <div
          className={handles.summonLineStages}
          role="group"
          aria-label="Linha principal"
        >
          {main.map((form) => {
            const kind = kindOf(form);
            const note = [
              kind !== form.name && kind,
              form.level && `nível ${form.level}`,
            ]
              .filter(Boolean)
              .join(', ');
            return (
              <button
                key={form.id}
                type="button"
                className={`${handles.summonStage}${form.id === formId ? ` ${applyModifiers(handles.summonStage, 'on')}` : ''}${form.id === root?.id && form.id !== formId ? ` ${applyModifiers(handles.summonStage, 'from')}` : ''}`}
                aria-pressed={form.id === formId}
                onClick={() => onChange(form.id)}
              >
                <i aria-hidden="true" />
                <b>{form.name}</b>
                {note && <small>{note}</small>}
              </button>
            );
          })}
        </div>
        {current?.parentId && (
          <p className={handles.summonLineNow}>
            <b>{current.name}</b>
            {`, ${(kindOf(current) || 'ramo').toLowerCase()} de ${nameOf(current.parentId) ?? 'outra forma'}`}
          </p>
        )}
      </div>
      {branches.length > 0 && (
        <div className={handles.summonBranches}>
          {roots.map((id) => (
            <div
              key={id}
              className={handles.summonBranch}
              role="group"
              aria-label={`Ramos de ${nameOf(id) ?? 'outra forma'}`}
            >
              <span className={handles.summonBranchFrom}>
                De {nameOf(id) ?? 'outra forma'}
              </span>
              <div className={handles.summonBranchList}>
                {shown.filter((f) => f.parentId === id).map(pick)}
              </div>
            </div>
          ))}
          {shown.length < branches.length && (
            <button
              type="button"
              className={handles.summonMore}
              onClick={() => setAll(true)}
            >
              Mostrar mais {branches.length - shown.length}
            </button>
          )}
        </div>
      )}
    </>
  );
};

export default FormPicker;
