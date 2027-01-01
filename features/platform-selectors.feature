Feature: Multi-platform selectors in dot.json
  As a user
  I want to specify platform selectors for module configuration blocks
  So that I can share links, installs, and depends across multiple operating systems without duplication

  Scenario Outline: Valid platform selectors are accepted and canonicalized
    When I validate the platform selector "<input>"
    Then the selector should be accepted as "<canonical>"

    Examples:
      | input                | canonical            |
      | darwin               | darwin               |
      | linux                | linux                |
      | windows              | windows              |
      | all                  | all                  |
      | darwin\|linux        | darwin\|linux        |
      | linux\|darwin        | darwin\|linux        |
      | darwin\|windows      | darwin\|windows      |
      | linux\|windows       | linux\|windows       |
      | darwin\|linux\|windows | darwin\|linux\|windows |
      | windows\|linux\|darwin | darwin\|linux\|windows |
      | !darwin              | !darwin              |
      | !linux               | !linux               |
      | !windows             | !windows             |

  Scenario Outline: Invalid and malformed platform selectors are rejected
    When I validate the platform selector "<input>"
    Then validation should fail with an invalid platform error

    Examples:
      | input            |
      |                  |
      | freebsd          |
      | darwin\|         |
      | \|darwin         |
      | darwin\|darwin   |
      | !all             |
      | all\|darwin      |
      | !darwin\|linux   |
      | darwin\|!linux   |
      | !(darwin\|linux) |
      | !!windows        |
      | Darwin           |
      | ALL              |
      | darwin \| linux  |

  Scenario: Schema accepts compound and negated selectors alongside top-level capabilities
    Given a module entry with:
      """json
      {
        "links": { ".zshrc": "~/.zshrc" },
        "installs": ["starship"],
        "depends": ["zsh"],
        "darwin|linux": { "installs": ["brew install starship"] },
        "!windows": { "links": { "config.toml": "~/.config/starship.toml" } }
      }
      """
    When I validate the module entry against dotfileEntryConfigSchema
    Then the schema validation should succeed

  Scenario Outline: Schema rejects unknown and invalid selector keys
    Given a module entry with an invalid key "<key>"
    When I validate the module entry against dotfileEntryConfigSchema
    Then the schema validation should fail

    Examples:
      | key      |
      | freebsd  |
      | foo      |
      | darwin\| |

  Scenario: Schema rejects duplicate canonical selectors in the same module
    Given a module entry with both "darwin|linux" and "linux|darwin" blocks
    When I validate the module entry against dotfileEntryConfigSchema
    Then the schema validation should fail

  Scenario: Resolution order merges matching blocks deterministically
    Given a module entry with:
      """json
      {
        "links": { "a.conf": "~/.a-top" },
        "depends": ["dep-top"],
        "installs": ["inst-top"],
        "all": {
          "links": { "a.conf": "~/.a-all" },
          "depends": ["dep-all", "dep-top"],
          "installs": ["inst-all"]
        },
        "darwin|linux|windows": {
          "links": { "a.conf": "~/.a-3os" },
          "depends": ["dep-3os"]
        },
        "!windows": {
          "links": { "a.conf": "~/.a-not-win" },
          "installs": ["inst-not-win"]
        },
        "darwin|linux": {
          "links": { "a.conf": "~/.a-dl" },
          "installs": ["inst-dl"]
        },
        "darwin|windows": {
          "links": { "a.conf": "~/.a-dw" },
          "installs": ["inst-dw"]
        },
        "darwin": {
          "links": { "a.conf": "~/.a-darwin" },
          "depends": ["dep-darwin"]
        }
      }
      """
    When I resolve the module for each platform
    Then "darwin" resolves link "a.conf" to "~/.a-darwin"
    And "darwin" resolves depends to "dep-top, dep-all, dep-3os, dep-darwin"
    And "darwin" resolves installs to "inst-top, inst-all, inst-not-win, inst-dl, inst-dw"
    And "linux" resolves link "a.conf" to "~/.a-dl"
    And "linux" resolves installs to "inst-top, inst-all, inst-not-win, inst-dl"
    And "windows" resolves link "a.conf" to "~/.a-dw"
    And "windows" resolves installs to "inst-top, inst-all, inst-dw"

  Scenario: Importing with a non-canonical compound platform writes the canonical key
    Given an initialized dotfiles repository
    And a source file "starship.toml"
    When I run "dotbreeze import prompt starship.toml --platform linux|darwin"
    Then dot.json should contain link "prompt/starship.toml" under "modules.prompt.darwin|linux.links"
    And dot.json should not contain key "linux|darwin" under "modules.prompt"

  Scenario: Importing with a negated platform writes under the negated selector block
    Given an initialized dotfiles repository
    And a source file "brew.sh"
    When I run "dotbreeze import prompt brew.sh --platform !windows"
    Then dot.json should contain link "prompt/brew.sh" under "modules.prompt.!windows.links"
