#!/bin/bash
###############################################################################
#  GitHub Actions deployment script
###############################################################################
set -e
trap 'exit 1' INT

if [[ "${COMMIT_MESSAGE}" =~ ^(SEMVER-MAJOR) ]]; then
  RELEASE_TYPE="major"
elif [[ "${COMMIT_MESSAGE}" =~ ^(SEMVER-PATCH|patch|hotfix) ]]; then
  RELEASE_TYPE="patch"
else
  RELEASE_TYPE="minor"
fi
echo "Executing deployment - BRANCH=${BRANCH}, COMMIT_MESSAGE=${COMMIT_MESSAGE}, RELEASE_TYPE=${RELEASE_TYPE}"

# Use the npm semver package to help determine release versions
echo "Installing semver"
npm i -g semver lerna lerna-changelog

echo "Checking out target branch"
git fetch --unshallow
git fetch --tags
git checkout "${BRANCH}"
git pull
git branch -avl

echo "Setting up git"
git config user.name "GitHub Actions"
git config user.email "actions@users.noreply.github.com"

# Ensure that git will return tags with pre-releases in the correct order (e.g. 0.1.0-rc.0 occurs before 0.1.0)
echo "Removing existing git tag versionsort configuration"
git config --global --unset-all versionsort.suffix || echo "No existing versionsort.suffix found it git configuration."
echo "Setting required git tag versionsort configuration"
git config --global --add versionsort.suffix -beta.
git config --global --add versionsort.suffix -rc.

# Calculate PREVIOUS_VERSION and NEW_VERSION based on the source and target of the merge
echo "Determining versions for release"
if [ "${BRANCH}" == "master" ]; then
    # Creating new release on the master branch, determine latest release version on master branch only
    if [ "$RELEASE_TYPE" == "patch" ]; then
        echo "Patch release on master branch, incrementing patch version."
        PREVIOUS_VERSION=$(git tag --list --merged master --sort=version:refname | egrep '^v[0-9]*\.[0-9]*\.[0-9]*$' | tail -1)
    else
        PREVIOUS_VERSION=$(git tag --list --merged master --sort=version:refname | egrep '^v[0-9]*\.[0-9]*\.[0-9]*(-rc\.[0-9]*)?$' | tail -1)
    fi
    echo "Latest build on the master branch is ${PREVIOUS_VERSION}"
    NEW_VERSION="v$(semver "${PREVIOUS_VERSION}" -i ${RELEASE_TYPE})"
elif [ "$BRANCH" == "develop" ]; then
    # Creating new release on the develop branch, determine latest release version on either develop or master
    PREVIOUS_VERSION=$(git tag --list --sort=version:refname | egrep '^v[0-9]*\.[0-9]*\.[0-9]*(-rc\.[0-9]*)?$' | tail -1)
    echo "Latest build in the repository is ${PREVIOUS_VERSION}"
    if [[ ${PREVIOUS_VERSION} =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
        # Most recent version is a production release on master, start a new prerelease on develop
        NEW_VERSION="v$(semver "${PREVIOUS_VERSION}" -i preminor --preid rc)"
    else
        # Most recent version is already a pre-release on the develop branch, just increment the pre-release number
        NEW_VERSION="v$(semver "${PREVIOUS_VERSION}" -i prerelease --preid rc)"
    fi
else
    echo "Skipping deployment for branch ${BRANCH}"
    exit 0
fi

echo "Updating version from ${PREVIOUS_VERSION} to ${NEW_VERSION}"
# Update package files versions, project inter-dependencies and lerna.json with new version number
lerna version "${NEW_VERSION}" --yes --no-push --force-publish --exact

# Generate changelog information for changes since the last tag
echo "Generating changelog updates for all changes between ${PREVIOUS_VERSION} and ${NEW_VERSION}"
lerna-changelog --from "${PREVIOUS_VERSION}" --to "${NEW_VERSION}" | cat - CHANGELOG.md > CHANGELOG.new && mv CHANGELOG.new CHANGELOG.md
git commit -a --amend --no-edit --no-verify

# Tag locally only, as the tag must not be pushed until the package-lock files have been synced (see below)
git tag "${NEW_VERSION}" -m "${NEW_VERSION}" -f

# Publish packages to npm
echo "Publishing latest packages to npm"
lerna publish --registry=https://registry.npmjs.org/ from-git --yes --pre-dist-tag rc --no-verify-access

# The Dockerfiles use `npm ci`, so each package's lockfile must reference the versions just published,
# and Jenkins builds the release tag, so the tag must include the updated lockfiles.
# This can only be done after publishing, as npm needs to resolve the new inter-package versions.
sync_package_locks() {
  for dockerfile in packages/*/Dockerfile; do
    (cd "$(dirname "${dockerfile}")" && npm install --package-lock-only --workspaces=false --ignore-scripts --no-audit --no-fund --min-release-age=7 --min-release-age-exclude='@defra-fish/*') || return 1
  done
}

# npm can take several minutes to make newly published versions installable, so allow up to 20 minutes
echo "Syncing package-lock files with the published versions"
LOCKS_SYNCED=false
MAX_ATTEMPTS=40
for attempt in $(seq 1 "${MAX_ATTEMPTS}"); do
  npm cache clean --force > /dev/null 2>&1 || true
  if sync_package_locks; then
    LOCKS_SYNCED=true
    break
  fi
  if [ "${attempt}" -lt "${MAX_ATTEMPTS}" ]; then
    echo "package-lock file sync failed (attempt ${attempt} of ${MAX_ATTEMPTS}). Retrying in 30 seconds."
    sleep 30
  fi
done

if [ "${LOCKS_SYNCED}" == "true" ]; then
  if [[ -n "$(git status --porcelain -- 'packages/*/package-lock.json')" ]]; then
    git add packages/*/package-lock.json
    git commit --amend --no-edit --no-verify
    git tag "${NEW_VERSION}" -m "${NEW_VERSION}" -f
  fi
else
  echo "ERROR: Unable to sync package-lock files. Pushing the release anyway so git matches npm, but Docker builds of ${NEW_VERSION} will fail until the package-lock files are updated."
fi

# Push new tag, updated changelog and package metadata to the remote
echo "Pushing new release to the remote"
git push origin "${BRANCH}:${BRANCH}" --no-verify

echo "Pushing new release tag to the remote"
git push origin "${NEW_VERSION}"

# If we've pushed a new release into master and it is not a hotfix/patch, then merge the changes back to develop
if [ "${BRANCH}" == "master" ] && [ "${RELEASE_TYPE}" != "patch" ]; then
  git checkout develop
  git merge -X theirs master
  git push origin develop:develop --no-verify
fi

if [ "${LOCKS_SYNCED}" != "true" ]; then
  exit 1
fi
