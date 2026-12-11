<template>
 <text class="edition-title" :class="{'is-long':text.length>13}" aria-hidden="true"><text v-for="(letter,index) in letters" :key="index" class="edition-letter-mask"><text class="edition-letter" :style="{'--letter-index':index}">{{letter===' '?'\u00a0':letter}}</text></text></text>
</template>
<script setup>
import {computed} from 'vue';
const props=defineProps({text:{type:String,required:true}});
const letters=computed(()=>Array.from(props.text));
</script>
