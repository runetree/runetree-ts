// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {resolveRuneSetRules, type ResolvedRuneSetRules, type ResolveRuneSetRulesOptions,
  type MutableResolvedFieldRule, type MutableResolvedRuneRule} from 'runetree/extend';
import type {RuneSetJD} from 'runetree';
declare const input:RuneSetJD;
const frozen:ResolvedRuneSetRules=resolveRuneSetRules(input);
// @ts-expect-error default views are readonly
frozen.fields.push({id:2,key:'field',type:'str',required:false});
// @ts-expect-error default Item properties are readonly
frozen.fields[0]!.type='str';
// @ts-expect-error default constraints are readonly
frozen.fields[0]!.constraint!.minimum=0;
const mutable=resolveRuneSetRules(input,{freezeViews:false});
const item:MutableResolvedFieldRule=mutable.fields[0]!;
const entity:MutableResolvedRuneRule=mutable.runes[0]!;
item.type='str';item.constraint={minimum:0,enum:[1,2]};item.constraint.enum!.push(3);
entity.parentIds.push(99);entity.props.owner='application';mutable.fields.splice(0,1);
// @ts-expect-error outer wrapper is readonly even with mutable views
mutable.fields=[];
declare const dynamic:ResolveRuneSetRulesOptions;
const uncertain=resolveRuneSetRules(input,dynamic);
// @ts-expect-error a dynamic flag cannot promise mutability
uncertain.fields[0]!.type='str';
// @ts-expect-error unknown options reject
resolveRuneSetRules(input,{freeze:false});
// @ts-expect-error only booleans are accepted
resolveRuneSetRules(input,{freezeViews:0});
// @ts-expect-error a type argument cannot claim mutable views without the runtime option
resolveRuneSetRules<false>(input);
