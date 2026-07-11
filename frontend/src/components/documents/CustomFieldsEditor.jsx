import { ExtractionField } from "./ExtractionField";
export const CustomFieldsEditor = ({ fields = [], currentValues, onCorrect, onEvidence }) => fields.length ? <section><h4 className="mb-2 text-sm font-semibold text-slate-900">Custom fields</h4><div className="grid gap-2 md:grid-cols-2">{fields.map((entry, index) => <ExtractionField key={`${entry.key}-${index}`} label={entry.label} fieldPath={`customFields.${index}.field`} field={entry.field} current={currentValues?.customFields?.[index]?.field} onCorrect={onCorrect} onEvidence={onEvidence} />)}</div></section> : null;

