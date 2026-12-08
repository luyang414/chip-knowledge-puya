export function artifactName(projectName) {
  if (/^[a-z0-9_][a-z0-9_.-]*$/iu.test(projectName)) return projectName
  return projectName.replace(/[^a-z0-9_.-]+/giu, '_').replace(/^[_.-]+|_+$/gu, '') || 'firmware'
}
