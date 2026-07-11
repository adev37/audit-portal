import { ExtractionField } from "./ExtractionField";
import { LineItemsEditor } from "./LineItemsEditor";
import { CustomFieldsEditor } from "./CustomFieldsEditor";
import { ExtractionIssuePanel } from "./ExtractionIssuePanel";

export const DynamicExtractionEditor = ({ result, onCorrect, onEvidence }) => {
  if (!result) return null;
  return <div className="space-y-4">
    <div className="grid gap-2 md:grid-cols-2">{Object.entries(result.commonFields || {}).map(([key, field]) => <ExtractionField key={key} label={key} fieldPath={`commonFields.${key}`} field={field} current={result.currentValues?.commonFields?.[key]} onCorrect={onCorrect} onEvidence={onEvidence} />)}</div>
    {Object.keys(result.specializedFields || {}).length ? <section><h4 className="mb-2 text-sm font-semibold">Specialized fields</h4><div className="grid gap-2 md:grid-cols-2">{Object.entries(result.specializedFields).map(([key, field]) => <ExtractionField key={key} label={key} fieldPath={`specializedFields.${key}`} field={field} current={result.currentValues?.specializedFields?.[key]} onCorrect={onCorrect} onEvidence={onEvidence} />)}</div></section> : null}
    <LineItemsEditor items={result.lineItems} currentValues={result.currentValues} onCorrect={onCorrect} onEvidence={onEvidence} />
    <CustomFieldsEditor fields={result.customFields} currentValues={result.currentValues} onCorrect={onCorrect} onEvidence={onEvidence} />
    <ExtractionIssuePanel issues={result.validationIssues} />
  </div>;
};

